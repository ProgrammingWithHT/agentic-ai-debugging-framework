import { describe, expect, it } from 'vitest';
import {
  MEASURES,
  NASA_TLX,
  TASKS,
  classifyTrust,
  likertScore,
  observationsCsv,
  proposalsCsv,
  rawTlx,
  ratingsCsv,
  studyPlan,
  summarise,
  trustCalibrationIndex,
  type Dataset,
  type Observation,
  type RunOutcome,
} from '../src/index';

const people = (n: number) => Array.from({ length: n }, (_, i) => studyPlan(i + 1, TASKS));

describe('Study plan', () => {
  it('gives 108 observations for 12 participants', () => {
    expect(people(12).flat().flatMap((block) => block.tasks)).toHaveLength(108);
  });

  it('gives everyone all nine tasks, each once', () => {
    for (const plan of people(18)) {
      expect(new Set(plan.flatMap((block) => block.tasks.map((t) => t.id))).size).toBe(9);
    }
  });

  it('puts every condition in every position equally often (Latin square)', () => {
    for (const condition of ['static', 'rules', 'adaptive']) {
      for (const position of [0, 1, 2]) {
        expect(people(12).filter((plan) => plan[position]!.condition === condition)).toHaveLength(4);
      }
    }
  });

  it('pairs every condition with every task set equally often over nine participants', () => {
    const pairs = people(9).flat().map((block) => `${block.condition}:${block.tasks[0]!.id}`);
    const counts = new Map(pairs.map((pair) => [pair, pairs.filter((p) => p === pair).length]));
    expect(counts.size).toBe(9);
    expect(new Set(counts.values())).toEqual(new Set([3]));
  });

  it('plants exactly one wrong proposal per condition', () => {
    for (const block of people(9).flat()) expect(block.tasks.filter((t) => t.seeded)).toHaveLength(1);
  });
});

describe('Trust calibration', () => {
  it.each([
    [true, true, true, false, 'true-compliance'],
    [false, true, true, true, 'true-verification'],
    [false, false, false, false, 'true-verification'],
    [true, false, false, false, 'true-verification'],
    [true, false, true, false, 'automation-bias'],
    [true, true, false, false, 'automation-skepticism'],
    [true, false, true, true, 'missed-error'],
    [false, true, true, false, 'unchecked'],
  ] as const)('high C %s, right %s, accepted %s, checked %s: %s', (highConfidence, correct, accepted, verified, label) => {
    expect(classifyTrust({ highConfidence, correct, accepted, verified })).toBe(label);
  });

  it('TCI is the calibrated share', () => {
    expect(trustCalibrationIndex(['true-compliance', 'true-verification', 'automation-bias', 'unchecked'])).toBe(0.5);
    expect(trustCalibrationIndex([])).toBeNaN();
  });
});

describe('Questionnaires', () => {
  it('raw NASA-TLX is the mean of the six scales', () => {
    expect(NASA_TLX).toHaveLength(6);
    expect(rawTlx({ mental: 60, physical: 0, temporal: 30, performance: 30, effort: 60, frustration: 0 })).toBe(30);
  });

  it('Likert answers become 0 to 100', () => {
    expect(likertScore([1, 1, 1])).toBe(0);
    expect(likertScore([3, 3, 3])).toBe(50);
    expect(likertScore([5, 5, 5])).toBe(100);
  });
});

describe('Evaluation outcomes', () => {
  const outcome = (seconds: number, status: RunOutcome['status'], interventions: number): RunOutcome => ({
    status, seconds, interventions, hiddenPassed: 2, hiddenTotal: 2, explanationsOpened: 0, synthetic: false, proposals: [],
    actions: { approvals: interventions, rejections: 0, riskDecisions: 0, expertDecisions: 0, edits: 0, undos: 0, retries: 0, stops: 0 },
  });
  const observation = (participant: number, seconds: number, status: RunOutcome['status'], hif: number): Observation => ({
    id: `p${participant}-${seconds}`, participant, expertise: 'expert', condition: 'adaptive', block: 1, position: 1, task: 'dep-a',
    category: 'dependency', agent: 'repair', seeded: false, finishedAt: '2026-01-01T00:00:00.000Z', outcome: outcome(seconds, status, hif),
    tlx: { mental: 50, physical: 0, temporal: 50, performance: 0, effort: 50, frustration: 0 }, audit: [],
  });
  const data: Dataset = {
    observations: [observation(1, 60, 'solved', 1), observation(1, 180, 'unsolved', 3), observation(2, 240, 'solved', 0)],
    ratings: [
      { id: 'p1', participant: 1, condition: 'adaptive', trust: [5, 5], satisfaction: [3, 3], uts: 100, uss: 50, finishedAt: '' },
    ],
  };

  it('has the six measures of the diagram, in its order', () => {
    expect(MEASURES.map((m) => m.short)).toEqual(['TA', 'TCT', 'HIF', 'UTS', 'USS', 'NASA-TLX']);
  });

  it('averages per person first, so that nobody counts three times', () => {
    expect(summarise(data, 'adaptive', 'tct')).toMatchObject({ n: 2, mean: 3 });
    expect(summarise(data, 'adaptive', 'ta')).toMatchObject({ n: 2, mean: 75 });
    expect(summarise(data, 'adaptive', 'hif')).toMatchObject({ n: 2, mean: 1 });
    expect(summarise(data, 'adaptive', 'tlx').mean).toBe(25);
    expect(summarise(data, 'adaptive', 'uts')).toMatchObject({ n: 1, mean: 100 });
  });

  it('shows no number where there is no data', () => {
    expect(summarise(data, 'static', 'ta')).toMatchObject({ n: 0, mean: NaN, sd: NaN });
    expect(summarise(data, 'adaptive', 'uts').sd).toBeNaN();
  });

  it('exports one row per observation and keeps odd text in its cell', () => {
    const odd = structuredClone(data);
    odd.observations[0]!.outcome.proposals = [
      { title: '=HYPERLINK("x"), "quoted"', seeded: null, c: 0.9, ac: 0.7, cs: 1, ma: 1, cl: -0.1, f: 0, e: 0, b: 0, h: 0, l: 0.1, i: 0.4, r: 0.04, a: 0.4, risk: 'low', state: 1, mode: 'full', accepted: true, verified: false, correct: true, trust: 'true-compliance' },
    ];
    expect(observationsCsv(odd).trim().split('\r\n')).toHaveLength(4);
    expect(proposalsCsv(odd)).toContain(`"'=HYPERLINK(""x""), ""quoted"""`);
    expect(proposalsCsv(odd)).toContain(',-0.1,');
    expect(ratingsCsv(odd)).toContain('1,Proposed,100,50,5,5,3,3');
  });
});
