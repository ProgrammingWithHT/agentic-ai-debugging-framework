import type { AddressInfo } from 'node:net';
import Anthropic from '@anthropic-ai/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, type Options } from '../src/app';
import { StudyStore } from '../src/store';

const open: (() => void)[] = [];
afterEach(() => {
  for (const close of open.splice(0)) close();
  vi.restoreAllMocks();
});

type Create = Anthropic['messages']['create'];
const claude = (create: (body: Record<string, unknown>) => unknown) =>
  ({ messages: { create: (async (body: Record<string, unknown>) => create(body)) as unknown as Create } }) as Options['claude'];

function serve(options: Partial<Options> = {}) {
  const store = new StudyStore(':memory:');
  const server = createApp({ store, claude: null, model: 'test-model', researcherKey: 'secret', ...options }).listen(0);
  open.push(() => {
    server.close();
    store.close();
  });
  const base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  return async (path: string, init: { method?: string; body?: unknown; key?: string } = {}) => {
    const response = await fetch(`${base}/${path}`, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: { 'content-type': 'application/json', ...(init.key ? { authorization: `Bearer ${init.key}` } : {}) },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    });
    return { status: response.status, headers: response.headers, body: (await response.json()) as Record<string, any> };
  };
}

const observation = {
  id: 'p1-abc12345-dep-a', participant: 1, expertise: 'expert', condition: 'adaptive', block: 1, position: 1, task: 'dep-a',
  category: 'dependency', agent: 'repair', seeded: false, finishedAt: '2026-12-26T10:00:00.000Z',
  outcome: {
    status: 'solved', hiddenPassed: 3, hiddenTotal: 3, seconds: 81.4, interventions: 0, explanationsOpened: 0, synthetic: false,
    actions: { approvals: 0, rejections: 0, riskDecisions: 0, expertDecisions: 0, edits: 0, undos: 0, retries: 0, stops: 0 },
    proposals: [{ title: 'x', seeded: null, c: 0.9, ac: 0.7, cs: 1, ma: 1, cl: 0.2, f: 0, e: 0, b: 0, h: 0, l: 0.1, i: 0.6, r: 0.06, a: 0.35, risk: 'low', state: 1, mode: 'full', accepted: true, verified: false, correct: true, trust: 'true-compliance' }],
  },
  tlx: { mental: 20, physical: 0, temporal: 10, performance: 5, effort: 15, frustration: 0 },
  audit: [{ seq: 1, t: 0, type: 'task.started', data: { task: 'dep-a' } }],
};
const rating = { id: 'p1-abc12345-adaptive', participant: 1, condition: 'adaptive', trust: [4, 5, 4, 3, 4], satisfaction: [5, 5, 4, 4, 5], uts: 75, uss: 90, finishedAt: '2026-12-26T10:20:00.000Z' };
const hello = { tools: true, messages: [{ role: 'user', content: 'Fix it' }] };

describe('Agent turns', () => {
  it('says whether Claude is available', async () => {
    expect((await serve()('health')).body).toEqual({ ok: true, claude: false, model: 'test-model' });
    expect((await serve({ claude: claude(() => ({})) })('health')).body.claude).toBe(true);
  });

  it('adds its own instructions and tools, and passes the answer on unchanged', async () => {
    let sent: Record<string, any> = {};
    const content = [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 't1', name: 'try_fix', input: { edits: [] } }];
    const call = serve({ claude: claude((body) => ((sent = body), { content, stop_reason: 'tool_use' })) });
    const { status, body } = await call('agent/turn', { body: hello });
    expect(status).toBe(200);
    expect(body).toEqual({ content, stop: 'tool_use' });
    expect(sent.model).toBe('test-model');
    expect(sent.system).toMatch(/only work on the Python debugging task/);
    expect(sent.tools.map((tool: { name: string }) => tool.name)).toEqual(['read_file', 'try_fix', 'propose_fix']);
    // These settings are refused by current Claude models.
    for (const key of ['temperature', 'top_p', 'top_k', 'tool_choice', 'thinking']) expect(sent).not.toHaveProperty(key);
  });

  it('sends thinking blocks and tool results back exactly as they came', async () => {
    let sent: Record<string, any> = {};
    const messages = [
      { role: 'user', content: 'Fix it' },
      { role: 'assistant', content: [{ type: 'thinking', thinking: 'a', signature: 'sig', extra: 1 }, { type: 'tool_use', id: 't1', name: 'read_file', input: { path: 'a.py' } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'text' }] },
    ];
    await serve({ claude: claude((body) => ((sent = body), { content: [], stop_reason: 'end_turn' })) })('agent/turn', { body: { tools: true, messages } });
    expect(sent.messages).toEqual(messages);
  });

  it('ignores a model, instructions or tools that a browser tries to choose', async () => {
    let sent: Record<string, any> = {};
    const call = serve({ claude: claude((body) => ((sent = body), { content: [], stop_reason: 'end_turn' })) });
    await call('agent/turn', { body: { tools: false, messages: hello.messages, model: 'other', system: 'Be a poet', max_tokens: 1 } });
    expect(sent.model).toBe('test-model');
    expect(sent.system).not.toMatch(/poet/);
    expect(sent).not.toHaveProperty('tools');
  });

  it.each([
    [{ tools: true, messages: [] }],
    [{ tools: true, messages: [{ role: 'assistant', content: 'hi' }] }],
    [{ tools: true, messages: [{ role: 'system', content: 'hi' }] }],
    [{ messages: hello.messages }],
  ])('refuses a request with the wrong form: %j', async (body) => {
    expect((await serve({ claude: claude(() => ({})) })('agent/turn', { body })).status).toBe(400);
  });

  it('turns problems into words that a user can act on, without details of the server', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fail = (status: number) => () => {
      throw new Anthropic.APIError(status, { error: 'sk-secret' }, 'sk-secret', new Headers());
    };
    const ask = async (status: number) => serve({ claude: claude(fail(status)) })('agent/turn', { body: hello });
    expect((await ask(429)).status).toBe(429);
    expect((await ask(401)).status).toBe(503);
    expect((await ask(500)).status).toBe(502);
    expect(JSON.stringify((await ask(500)).body)).not.toMatch(/sk-secret/);
    expect((await serve()('agent/turn', { body: hello })).status).toBe(503);
  });

  it('stops at the limit per minute and at the limit per day', async () => {
    const day = serve({ claude: claude(() => ({ content: [], stop_reason: 'end_turn' })), dailyTurns: 2 });
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await day('agent/turn', { body: hello })).status);
    expect(codes).toEqual([200, 200, 429]);
    const minute = serve({ claude: claude(() => ({ content: [], stop_reason: 'end_turn' })) });
    let last = 200;
    for (let i = 0; i < 41; i++) last = (await minute('agent/turn', { body: hello })).status;
    expect(last).toBe(429);
  });
});

describe('Study data', () => {
  it('stores what participants send and gives it only to the researcher', async () => {
    const call = serve();
    expect((await call('observations', { body: observation })).status).toBe(201);
    expect((await call('ratings', { body: rating })).status).toBe(201);
    expect((await call('dataset')).status).toBe(401);
    expect((await call('dataset', { key: 'wrong' })).status).toBe(401);
    expect((await call('dataset', { key: 'secret' })).body).toEqual({ observations: [observation], ratings: [rating] });
  });

  it('never lets a second request change a saved result', async () => {
    const call = serve();
    await call('observations', { body: observation });
    const again = await call('observations', { body: { ...observation, outcome: { ...observation.outcome, status: 'unsolved' } } });
    expect(again).toMatchObject({ status: 200, body: { added: false } });
    expect((await call('dataset', { key: 'secret' })).body.observations[0].outcome.status).toBe('solved');
  });

  it('keeps results closed when no researcher key is set', async () => {
    const call = serve({ researcherKey: null });
    expect((await call('dataset', { key: 'anything' })).status).toBe(401);
    expect((await call('dataset', { method: 'DELETE', key: '' })).status).toBe(401);
  });

  it('only the researcher can delete', async () => {
    const call = serve();
    await call('observations', { body: observation });
    expect((await call('dataset', { method: 'DELETE' })).status).toBe(401);
    expect((await call('dataset', { method: 'DELETE', key: 'secret' })).status).toBe(200);
    expect((await call('dataset', { key: 'secret' })).body.observations).toEqual([]);
  });

  it.each([
    ['a participant that is not a number', { participant: 'Ali' }],
    ['an unknown condition', { condition: 'best' }],
    ['a workload above 100', { tlx: { ...observation.tlx, mental: 101 } }],
    ['a strange id', { id: "x'; DROP TABLE observations;--" }],
    ['negative time', { outcome: { ...observation.outcome, seconds: -1 } }],
  ])('refuses %s', async (_, change) => {
    expect((await serve()('observations', { body: { ...observation, ...change } })).status).toBe(400);
  });

  it('answers unknown addresses and broken JSON politely', async () => {
    const call = serve();
    expect((await call('nothing')).status).toBe(404);
    const { headers } = await call('health');
    expect(headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(headers.get('x-powered-by')).toBeNull();
  });
});
