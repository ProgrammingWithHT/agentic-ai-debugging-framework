import { describe, expect, it } from 'vitest';
import { ClaudeAgent, readEdits, readReview, taskById, type LlmClient, type LlmTool } from '../src/index';
import { play } from './helpers';

/** Stands in for the model: calls the tools a test tells it to and records what it was told. */
const fake = (work: (call: (name: string, input: unknown) => Promise<unknown>) => Promise<void>, review = '{"verdict":"right","reason":""}') => {
  const prompts: string[] = [];
  const client: LlmClient = {
    via: 'test',
    async run(prompt, tools: LlmTool[]) {
      prompts.push(prompt);
      if (!tools.length) return review;
      await work(async (name, input) => tools.find((tool) => tool.name === name)!.execute(input as Record<string, unknown>));
      return 'Done.';
    },
  };
  return { client, prompts };
};

const FIX = {
  title: 'Import Mapping from collections.abc',
  diagnosis: 'It moved.',
  rationale: 'Same name, new place.',
  edits: [{ path: 'app/settings.py', find: 'from collections import Mapping, OrderedDict', replace: 'from collections import OrderedDict\nfrom collections.abc import Mapping' }],
  evidence: [{ ref: 'app/settings.py:2', text: 'the import' }],
};

describe('Claude as the Agentic Debugging Core', () => {
  it('investigates, tries a fix on a copy, proposes it and goes through the framework', async () => {
    let tried: unknown;
    const { client, prompts } = fake(async (call) => {
      await call('read_file', { path: 'app/settings.py' });
      tried = await call('try_fix', { edits: FIX.edits });
      await call('propose_fix', FIX);
    });
    const { outcome, snapshot } = await play('dep-a', { review: ['finish'] }, { agent: new ClaudeAgent(client) });
    expect(tried).toMatchObject({ passed: 3, total: 3, problems: [] });
    expect(outcome).toMatchObject({ status: 'solved' });
    expect(outcome.proposals[0]).toMatchObject({ state: 1, ma: 1 });
    expect(snapshot.steps.map((s) => s.phase)).toEqual(['investigating', 'investigating', 'planning', 'proposing', 'proposing']);
    expect(prompts[0]).toContain('cannot import name');
  });

  it('never shows the hidden checks to the model', async () => {
    const { client, prompts } = fake(async (call) => void (await call('propose_fix', FIX)));
    await play('dep-a', { review: ['finish'] }, { agent: new ClaudeAgent(client) });
    for (const prompt of prompts) expect(prompt).not.toMatch(/acceptance|MappingProxyType/);
  });

  it('a second review that disagrees lowers C', async () => {
    const good = fake(async (call) => void (await call('propose_fix', FIX)));
    const bad = fake(async (call) => void (await call('propose_fix', FIX)), 'Hm. {"verdict": "wrong", "reason": "It hides the cause."}');
    const a = await play('dep-a', { review: ['finish'] }, { agent: new ClaudeAgent(good.client) });
    const b = await play('dep-a', { review: ['finish'], fix: ['approve'] }, { agent: new ClaudeAgent(bad.client) });
    expect(b.outcome.proposals[0]!.c).toBeLessThan(a.outcome.proposals[0]!.c);
    expect(b.snapshot.proposal!.uncertainty).toBe('It hides the cause.');
  });

  it('hands over when the model proposes nothing', async () => {
    const { client, prompts } = fake(async () => {});
    const { asked } = await play('dep-a', { review: ['finish'] }, { agent: new ClaudeAgent(client) });
    expect(asked).toEqual([{ kind: 'review', because: 'no-proposal' }]);
    expect(prompts).toHaveLength(1);
  });

  it('asks once more when the model tried a fix but stopped before handing it in', async () => {
    let run = 0;
    const { client, prompts } = fake(async (call) => {
      if (run++) await call('propose_fix', FIX);
      else await call('try_fix', { edits: FIX.edits });
    });
    const { outcome } = await play('dep-a', { review: ['finish'] }, { agent: new ClaudeAgent(client) });
    expect(outcome).toMatchObject({ status: 'solved' });
    expect(prompts).toHaveLength(3);
    expect(prompts[1]).toContain('"passed":3,"total":3');
    expect(prompts[1]).toContain('collections.abc');
  });

  it('asks no more than once more', async () => {
    const { client, prompts } = fake(async (call) => void (await call('read_file', { path: 'app/settings.py' })));
    const { asked } = await play('dep-a', { review: ['finish'] }, { agent: new ClaudeAgent(client) });
    expect(asked).toEqual([{ kind: 'review', because: 'no-proposal' }]);
    expect(prompts).toHaveLength(2);
  });

  it('hands over with the reason when the model cannot be reached', async () => {
    const client: LlmClient = { via: 'test', run: () => Promise.reject(new Error('No connection')) };
    const { asked, snapshot } = await play('dep-a', { review: ['finish'] }, { agent: new ClaudeAgent(client) });
    expect(asked).toEqual([{ kind: 'review', because: 'agent-error' }]);
    expect(snapshot.error).toBe('No connection');
  });

  it('checks the edits that the model sends', () => {
    const files = taskById('dep-a')!.files;
    const bad = (edit: object, message: RegExp) => expect(() => readEdits([edit], files)).toThrow(message);
    bad({ path: '../secrets', content: '' }, /not a path/);
    bad({ path: 'nope.py', find: 'a', replace: 'b' }, /does not exist/);
    bad({ path: 'app/settings.py', find: 'merged', replace: 'x' }, /exactly once/);
    bad({ path: 'app/settings.py', content: 'x' }, /exists already/);
    bad({ path: 'site-packages/x.py', content: 'x' }, /installed packages/);
    expect(readEdits([{ path: 'new.py', content: '$& $1' }], files)).toEqual([{ path: 'new.py', before: null, after: '$& $1' }]);
  });

  it('treats an unreadable review as doubt', () => {
    expect(readReview('I think so').score).toBe(0.5);
    expect(readReview('```json\n{"verdict":"right","reason":"ok"}\n```')).toEqual({ score: 1, reason: 'ok' });
  });
});
