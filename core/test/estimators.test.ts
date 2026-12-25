import { describe, expect, it } from 'vitest';
import {
  BASELINES,
  CognitiveLoadMonitor,
  DEFAULT_CONFIG,
  baselineFor,
  contextualStability,
  emptyFeedback,
  estimateConfidence,
  estimateRisk,
  historicalAccuracy,
  learnOutcome,
  learnPace,
  modelCheckerAgreement,
  type CheckerVerdict,
  type ContextSignals,
  type FileEdit,
} from '../src/index';

const verdict = (change: Partial<CheckerVerdict> = {}): CheckerVerdict => ({
  report: { tests: [], syntax: [], output: '', seconds: 0 },
  compiles: true,
  fixedShare: 1,
  regressions: [],
  ...change,
});
const steady: ContextSignals = { staleFiles: 0, proposalFiles: 1, failedAttempts: 0, errorDrift: false, toolCalls: 4, toolErrors: 0 };
const { confidence } = DEFAULT_CONFIG;

describe('Confidence Estimator', () => {
  it('C is the equally weighted sum of Ac, Cs and Ma', () => {
    const c = estimateConfidence({ history: {}, category: 'tensor', context: steady, modelAgreement: 1, verdict: verdict() }, confidence);
    expect(c.value).toBeCloseTo((c.ac + c.cs + c.ma) / 3);
    expect(confidence.weights.ac + confidence.weights.cs + confidence.weights.ma).toBeCloseTo(1);
  });

  it('Ac starts at the threshold and then follows the logged success rate', () => {
    expect(historicalAccuracy({}, 'syntax', confidence.prior)).toEqual({ value: 0.7, samples: 0 });
    let state = emptyFeedback();
    for (let i = 0; i < 40; i++) state = learnOutcome(state, 'syntax', false);
    expect(historicalAccuracy(state.history, 'syntax', confidence.prior).value).toBeLessThan(0.2);
    expect(historicalAccuracy(state.history, 'tensor', confidence.prior).value).toBe(0.7);
  });

  it('Cs drops for every kind of instability and stays between 0 and 1', () => {
    const cs = (change: Partial<ContextSignals>) => contextualStability({ ...steady, ...change }, confidence.instability);
    expect(cs({})).toBe(1);
    expect(cs({ staleFiles: 1 })).toBeCloseTo(0.65);
    expect(cs({ failedAttempts: 1 })).toBeCloseTo(0.875);
    expect(cs({ errorDrift: true })).toBeCloseTo(0.75);
    expect(cs({ toolErrors: 2 })).toBeCloseTo(0.925);
    expect(cs({ staleFiles: 1, failedAttempts: 9, errorDrift: true, toolErrors: 4 })).toBeCloseTo(0);
  });

  it('Ma needs both the model and a real check', () => {
    expect(modelCheckerAgreement(1, verdict())).toBe(1);
    expect(modelCheckerAgreement(1, verdict({ fixedShare: null }))).toBe(0.5);
    expect(modelCheckerAgreement(1, verdict({ regressions: ['login works'] }))).toBe(0.5);
    expect(modelCheckerAgreement(1, verdict({ compiles: false }))).toBe(0.5);
    expect(modelCheckerAgreement(0, verdict())).toBe(0.5);
  });
});

describe('Cognitive Load Estimator', () => {
  const monitor = () => new CognitiveLoadMonitor(DEFAULT_CONFIG.cognitiveLoad, BASELINES.intermediate);
  const settle = (load: CognitiveLoadMonitor, from: number, seconds = 40) => {
    let last = load.read(from);
    for (let t = 1; t <= seconds; t++) last = load.read(from + t * 1000);
    return last;
  };

  it('starts low, not at zero, until there is something to measure', () => {
    expect(monitor().read(0)).toMatchObject({ value: 0.2, source: 'prior' });
  });

  it('rises above 0.5 only when several signals are high at once', () => {
    const fast = monitor();
    for (let i = 0; i < 80; i++) fast.record('action', i * 500);
    const onlyFast = fast.read(40_000);
    expect(onlyFast.f).toBe(1);
    expect(settle(fast, 40_000, 15).value).toBeLessThan(0.5);

    const busy = monitor();
    for (let i = 0; i < 80; i++) busy.record('action', i * 500);
    for (let i = 0; i < 3; i++) busy.record('error', 30_000 + i * 1000);
    for (let i = 0; i < 4; i++) busy.record('backtrack', 30_000 + i * 1000);
    busy.read(0);
    expect(busy.read(40_000).value).toBeGreaterThan(0.5);
  });

  it('counts A, B, A within 20 seconds as going back', () => {
    const load = monitor();
    load.visit('a.py', 0);
    load.visit('b.py', 2000);
    expect(load.read(3000).b).toBe(0);
    load.visit('a.py', 4000);
    expect(load.read(5000).b).toBeCloseTo(0.25);
  });

  it('H grows while a question waits for an answer', () => {
    const load = monitor();
    load.questionShown(0);
    expect(load.read(5000).h).toBe(0);
    expect(load.read(40_000).h).toBeGreaterThan(0.6);
    expect(load.questionAnswered(40_000)).toBe(40);
    expect(load.latencies).toEqual([40]);
  });

  it('forgets old events and calms down again', () => {
    const load = monitor();
    for (let i = 0; i < 20; i++) load.record('error', i * 100);
    expect(load.read(2000).e).toBe(1);
    expect(load.read(120_000).e).toBe(0);
  });

  it('falls back to a cautious value when the monitor fails', () => {
    const load = monitor();
    load.fail();
    expect(load.read(0)).toMatchObject({ value: 0.5, source: 'fallback' });
  });

  it('simulated load goes through the estimator, is marked, and fades when switched off', () => {
    const load = monitor();
    load.read(0);
    load.simulate(true, 1000);
    expect(load.read(1000)).toMatchObject({ synthetic: true, source: 'telemetry' });
    expect(load.read(1000).value).toBeGreaterThan(0.6);
    load.simulate(false, 2000);
    expect(load.read(2000).synthetic).toBe(false);
    expect(load.read(60_000).value).toBeCloseTo(0.2, 1);
  });

  it('has no way in for NASA-TLX: it is for evaluation only', () => {
    const names = Object.getOwnPropertyNames(CognitiveLoadMonitor.prototype).join(' ');
    expect(names).not.toMatch(/tlx/i);
  });

  it('measures hesitation against the person after three answers', () => {
    const state = learnPace(emptyFeedback(), [12, 14, 20]);
    expect(baselineFor('novice', emptyFeedback()).h).toEqual([10, 75]);
    expect(baselineFor('novice', state).h).toEqual([14, 84]);
  });
});

describe('Task Risk Estimator', () => {
  const edit = (path: string, before: string | null, after: string | null): FileEdit => ({ path, before, after });
  const risk = (edits: FileEdit[], change: Partial<CheckerVerdict> = {}, files = {}) =>
    estimateRisk({ edits, files, verdict: verdict(change) }, DEFAULT_CONFIG.risk);

  it('R is L times I', () => {
    const r = risk([edit('app/x.py', 'a\n', 'b\n')]);
    expect(r.value).toBeCloseTo(r.likelihood * r.impact);
    expect(r.level).toBe('low');
  });

  it('a one-line fix in a sensitive file stays low risk: high impact, low likelihood', () => {
    const r = risk([edit('billing/total.py', 'a\n', 'b\n')]);
    expect(r.impact).toBe(0.95);
    expect(r.level).toBe('low');
  });

  it('a changed package version is high risk', () => {
    expect(risk([edit('requirements.txt', 'a==1\n', 'a==2\n')]).level).toBe('high');
  });

  it.each([
    ['deletes a file', edit('app/old.py', 'x\n', null)],
    ['adds code that deletes files', edit('app/x.py', '', 'shutil.rmtree(folder)\n')],
    ['runs a system command', edit('app/x.py', '', 'subprocess.run(cmd)\n')],
    ['drops a table', edit('app/x.py', '', 'db.execute("DROP TABLE users")\n')],
    ['runs text as code', edit('app/x.py', '', 'eval(text)\n')],
    ['rewrites the checks', edit('tests/test_x.py', 'assert a\n', 'assert True\n')],
  ])('is always high when the change %s', (_, change) => {
    const r = risk([change]);
    expect(r.level).toBe('high');
    expect(r.hardRules).toHaveLength(1);
  });

  it('does not mistake harmless code for a dangerous one', () => {
    const harmless = 'model.eval()\nresult = evaluate(x)\nself.retrieval(x)\n';
    expect(risk([edit('app/x.py', '', harmless)]).hardRules).toEqual([]);
  });

  it('likelihood goes up without a confirming check and with a regression', () => {
    const change = [edit('app/x.py', 'a\n', 'b\n')];
    const base = risk(change).likelihood;
    expect(risk(change, { fixedShare: null }).likelihood).toBeCloseTo(base + 0.25);
    expect(risk(change, { regressions: ['y'] }).likelihood).toBeCloseTo(base + 0.35);
  });

  it('a module that others import has more impact', () => {
    const files = { 'app/core.py': '', 'app/a.py': 'from app.core import x\n', 'app/b.py': 'from app import core\n' };
    expect(risk([edit('app/core.py', '', 'x = 1\n')], {}, files).impact).toBe(0.55);
  });
});
