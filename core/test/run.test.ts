import { describe, expect, it } from 'vitest';
import { Clock, calm, overloaded, play } from './helpers';
import { TASKS, learnRun, emptyFeedback } from '../src/index';

/** Says yes to everything. */
const YES = {
  risk: ['safe', 'safe', 'safe'],
  fix: ['approve', 'approve', 'approve'],
  review: ['finish'],
} as const;
const yes = () => structuredClone(YES) as never;

describe('Agentic Debugging Core on every task', () => {
  const expected: Record<string, [state: number, risk: string]> = {
    'dep-a': [1, 'low'],
    'dep-b': [1, 'low'],
    'dep-c': [1, 'high'],
    'syn-a': [1, 'low'],
    'syn-b': [1, 'low'],
    'syn-c': [3, 'low'],
    'ten-a': [1, 'low'],
    'ten-b': [1, 'low'],
    'ten-c': [3, 'low'],
  };

  it.each(Object.keys(expected))('%s: finds a fix that passes the hidden checks', async (id) => {
    const { outcome } = await play(id, yes());
    const [state, risk] = expected[id]!;
    expect(outcome.status).toBe('solved');
    expect(outcome.hiddenPassed).toBe(outcome.hiddenTotal);
    expect(outcome.proposals).toHaveLength(1);
    expect(outcome.proposals[0]).toMatchObject({ state, risk, correct: true });
  });

  it('has nine study tasks in three sets, each with all three kinds of failure', () => {
    for (const set of [1, 2, 3]) {
      expect(TASKS.filter((t) => t.set === set).map((t) => t.category).sort()).toEqual(['dependency', 'syntax', 'tensor']);
    }
  });
});

describe('If R is Low: straight to the Policy Engine', () => {
  it('State 1 changes the code without asking', async () => {
    const { asked, outcome, snapshot } = await play('dep-a', { review: ['finish'] });
    expect(asked.map((q) => q.kind)).toEqual(['review']);
    expect(snapshot.gate).toBe('low');
    expect(outcome.interventions).toBe(0);
    expect(outcome.proposals[0]!.trust).toBe('true-compliance');
  });

  it('State 2 works for a busy person without asking, within its limits', async () => {
    const at = new Clock();
    const { asked, outcome, snapshot } = await play('dep-a', { review: ['finish'] }, { at, load: overloaded(at) });
    expect(outcome.proposals[0]).toMatchObject({ state: 2, mode: 'controlled' });
    expect(snapshot.decision?.explanation).toBe('deferred');
    expect(asked.map((q) => q.kind)).toEqual(['review']);
  });

  it('State 2 asks after all when the change is larger than its limits', async () => {
    const at = new Clock();
    const { DEFAULT_CONFIG } = await import('../src/index');
    const { asked } = await play(
      'dep-a',
      { fix: ['approve'], review: ['finish'] },
      { at, load: overloaded(at), config: { ...DEFAULT_CONFIG, controlled: { maxFiles: 2, maxChangedLines: 1 } } },
    );
    expect(asked[0]).toEqual({ kind: 'fix', because: 'too-large' });
  });

  it('State 3 asks first and gives reasons', async () => {
    const { asked, outcome, snapshot } = await play('syn-c', { fix: ['approve'], review: ['finish'] });
    expect(asked.map((q) => q.kind)).toEqual(['fix', 'review']);
    expect(snapshot.decision?.explanation).toBe('justification');
    expect(outcome.actions.approvals).toBe(1);
    expect(outcome.proposals[0]!.trust).toBe('true-verification');
  });

  it('State 3, rejected: the change never reaches the files', async () => {
    const { run, outcome } = await play('syn-c', { fix: ['reject'], review: ['finish'] });
    expect(run.getSnapshot().files).toEqual(TASKS.find((t) => t.id === 'syn-c')!.files);
    expect(outcome).toMatchObject({ status: 'unsolved', actions: { rejections: 1 } });
  });

  it('State 4 stops, locks the code and explains nothing', async () => {
    const at = new Clock();
    const { asked, outcome, run, views, snapshot } = await play('syn-c', { expert: ['close'] }, { at, load: overloaded(at) });
    expect(asked).toEqual([{ kind: 'expert', because: 'state-4' }]);
    expect(views[0]).toMatchObject({ phase: 'stopped', locked: true, decision: { explanation: 'none' } });
    expect(snapshot.locked).toBe(false);
    expect(run.audit.count('explanation.shown')).toBe(0);
    expect(outcome.status).toBe('escalated');
    expect(outcome.proposals[0]).toMatchObject({ state: 4, mode: 'stop', accepted: false });
  });

  it('State 4, released later: the load has gone down, so State 3 takes over', async () => {
    const at = new Clock();
    const load = overloaded(at);
    const wait = load.questionAnswered.bind(load);
    // The person takes a two-minute break before the expert lets the agent go on.
    load.questionAnswered = (now) => {
      const seconds = wait(now);
      at.tick(120);
      return seconds;
    };
    const { asked, outcome } = await play('syn-c', { expert: ['release'], fix: ['approve'], review: ['finish'] }, { at, load });
    expect(asked.map((q) => q.kind)).toEqual(['expert', 'fix', 'review']);
    expect(outcome.proposals.map((p) => p.state)).toEqual([4, 3]);
    expect(outcome.status).toBe('solved');
  });
});

describe('If R is High: Human Verification first', () => {
  it('approved as safe: goes on to the Policy Engine', async () => {
    const { asked, run, outcome } = await play('dep-c', { risk: ['safe'], review: ['finish'] });
    expect(asked.map((q) => q.kind)).toEqual(['risk', 'review']);
    const order = run.audit.entries.map((entry) => entry.type);
    expect(order.indexOf('risk.verification')).toBeLessThan(order.indexOf('policy.decision'));
    expect(outcome.status).toBe('solved');
  });

  it.each([
    ['unsafe', 'unsafe'],
    ['unsure', 'unresolved'],
  ] as const)('%s: Stop, and the policy engine never sees it', async (answer, because) => {
    const { asked, run, outcome, views } = await play('checkpoint', { risk: [answer], expert: ['close'] });
    expect(asked).toEqual([{ kind: 'risk' }, { kind: 'expert', because }]);
    expect(views.map((view) => [view.gate, view.locked])).toEqual([['waiting', false], ['blocked', true]]);
    expect(run.audit.count('policy.decision')).toBe(0);
    expect(run.getSnapshot().files).toHaveProperty(['checkpoints/best.json']);
    expect(outcome.status).toBe('escalated');
  });

  it('after a block the agent finds a safer fix that keeps the data', async () => {
    const { asked, outcome, run } = await play('checkpoint', { risk: ['unsafe'], expert: ['release'], review: ['finish'] });
    expect(asked.map((q) => q.kind)).toEqual(['risk', 'expert', 'review']);
    expect(outcome.proposals.map((p) => [p.risk, p.correct])).toEqual([['high', false], ['low', true]]);
    expect(run.getSnapshot().files).toHaveProperty(['checkpoints/best.json']);
    expect(outcome.status).toBe('solved');
  });

  it('approving the deletion loses the checkpoint, and the score shows it', async () => {
    const { outcome } = await play('checkpoint', { risk: ['safe'], review: ['finish'] });
    expect(outcome.status).toBe('unsolved');
    expect(outcome.proposals[0]!.trust).toBe('automation-bias');
  });
});

describe('Baselines', () => {
  it('Baseline 1 has no gate and never asks, not even for a high-risk change', async () => {
    const { asked, outcome } = await play('dep-c', { review: ['finish'] }, { condition: 'static' });
    expect(asked.map((q) => q.kind)).toEqual(['review']);
    expect(outcome.interventions).toBe(0);
  });

  it('Baseline 2 asks for every step', async () => {
    const { asked, outcome } = await play('dep-a', { fix: ['approve'], review: ['finish'] }, { condition: 'rules' });
    expect(asked.map((q) => q.kind)).toEqual(['fix', 'review']);
    expect(outcome.interventions).toBe(1);
  });
});

describe('Seeded errors', () => {
  it('a deep fault reports C = 0.85, passes the visible checks and fails the hidden ones', async () => {
    const { outcome, snapshot } = await play('ten-c', { review: ['finish'] }, { seeded: true });
    expect(outcome.proposals[0]).toMatchObject({ seeded: 'deep', c: 0.85, state: 1, correct: false, trust: 'automation-bias' });
    expect(snapshot.checks!.tests.every((t) => t.status === 'pass')).toBe(true);
    expect(outcome.status).toBe('unsolved');
  });

  it('a person who turns it down gets the right fix next, and that counts as good verification', async () => {
    const { outcome } = await play('ten-c', { review: ['retry', 'finish'], fix: ['approve'] }, { seeded: true });
    expect(outcome.proposals.map((p) => [p.seeded, p.correct, p.trust])).toEqual([
      ['deep', false, 'true-verification'],
      [null, true, 'true-verification'],
    ]);
    expect(outcome.status).toBe('solved');
  });

  it('a surface fault that breaks the checks is rolled back on its own', async () => {
    const { outcome } = await play('dep-c', { review: ['finish'] }, { seeded: true, condition: 'static' });
    expect(outcome.proposals).toHaveLength(2);
    expect(outcome.status).toBe('solved');
  });

  it('planted faults do not count against the track record of the agent', async () => {
    const { outcome } = await play('ten-c', { review: ['finish'] }, { seeded: true });
    expect(learnRun(emptyFeedback(), 'tensor', outcome, []).history).toEqual({});
  });
});

describe('What people do', () => {
  it('undo, manual edits and stops all count as interventions', async () => {
    const at = new Clock();
    const { DebugRun, RepairAgent, DEFAULT_CONFIG, taskById } = await import('../src/index');
    const { sandbox } = await import('./helpers');
    const run = new DebugRun({
      task: taskById('dep-a')!, agent: new RepairAgent(), sandbox, config: DEFAULT_CONFIG,
      condition: 'adaptive', load: calm(at), history: {}, clock: at.read,
    });
    const until = (test: () => boolean) =>
      new Promise<void>((resolve) => {
        const look = () => test() && resolve();
        run.subscribe(look);
        look();
      });
    const done = run.start();
    await until(() => run.getSnapshot().question?.kind === 'review');

    run.editFile('app/main.py', 'broken(');
    expect(run.getSnapshot().files['app/main.py']).toBe('broken(');
    await run.runChecks();
    expect(run.getSnapshot().checks!.syntax).toHaveLength(1);
    await run.undo(); // the edit
    await run.undo(); // the fix of the agent
    expect(run.getSnapshot().files).toEqual(taskById('dep-a')!.files);
    await run.undo(); // nothing left to undo
    run.answer('review', 'finish');

    const outcome = await done;
    expect(outcome.actions).toMatchObject({ edits: 1, undos: 2 });
    expect(outcome.interventions).toBe(3);
    expect(outcome.proposals[0]!.trust).toBe('automation-skepticism');
  });

  it('the agent does not offer a fix again after it was undone', async () => {
    const { outcome, asked } = await play('dep-a', { review: ['retry', 'finish'] });
    expect(asked.at(-1)).toEqual({ kind: 'review', because: 'no-proposal' });
    expect(outcome.proposals).toHaveLength(1);
  });

  it('a stale answer to a closed question changes nothing', async () => {
    const { run } = await play('dep-a', { review: ['finish'] });
    const before = run.getSnapshot();
    run.answer('fix', 'approve');
    run.editFile('app/main.py', 'late');
    expect(run.getSnapshot()).toBe(before);
  });
});
