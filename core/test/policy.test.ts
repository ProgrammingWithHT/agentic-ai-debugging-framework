import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, UnclearedRiskError, autonomyIndex, control, decide, type PolicyInput } from '../src/index';

const at = (c: number, cl: number, extra: Partial<PolicyInput> = {}) =>
  decide({ c, cl, risk: 'low', clearance: 'not-needed', ...extra }, DEFAULT_CONFIG).state;

describe('Policy Engine: the four states of the diagram', () => {
  it.each([
    [0.9, 0.2, 1],
    [0.9, 0.8, 2],
    [0.4, 0.2, 3],
    [0.4, 0.8, 4],
  ] as const)('C %d and CL %d give State %d', (c, cl, state) => expect(at(c, cl)).toBe(state));

  it('puts both borders on the side that the diagram prints: C ≥ 0.7 and CL ≥ 0.5', () => {
    expect(at(0.7, 0.4999)).toBe(1);
    expect(at(0.7, 0.5)).toBe(2);
    expect(at(0.6999, 0.4999)).toBe(3);
    expect(at(0.6999, 0.5)).toBe(4);
  });

  it('covers every pair of values, with no gap between low and high load', () => {
    for (let c = 0; c <= 1; c += 0.05) for (let cl = 0; cl <= 1; cl += 0.05) expect([1, 2, 3, 4]).toContain(at(c, cl));
  });

  it('gives the expected states for a session that goes from calm to crisis and back', () => {
    const trace = [[0.9, 0.2], [0.5, 0.3], [0.8, 0.85], [0.35, 0.9], [0.85, 0.4]] as const;
    expect(trace.map(([c, cl]) => at(c, cl))).toEqual([1, 3, 2, 4, 1]);
  });
});

describe('Policy Engine: guardrails', () => {
  it('refuses a high-risk change that nobody has approved, however sure the agent is', () => {
    expect(() => at(1, 0, { risk: 'high', clearance: null })).toThrow(UnclearedRiskError);
    expect(() => at(1, 0, { risk: 'high', clearance: 'not-needed' })).toThrow(UnclearedRiskError);
  });

  it('lets an approved high-risk change through and still applies C and CL', () => {
    expect(at(0.9, 0.2, { risk: 'high', clearance: 'approved' })).toBe(1);
    expect(at(0.5, 0.9, { risk: 'high', clearance: 'approved' })).toBe(4);
  });

  it('stops when C or CL is not a number', () => {
    expect(at(NaN, 0.1)).toBe(4);
    expect(at(0.9, NaN)).toBe(4);
  });

  it('never prints a rounded value that contradicts the rule', () => {
    const { rule } = decide({ c: 0.6996, cl: 0.4999, risk: 'low', clearance: 'not-needed' }, DEFAULT_CONFIG);
    expect(rule).toBe('C 0.6996 < 0.7 and CL 0.4999 < 0.5');
  });
});

describe('Conditions', () => {
  const input = (c: number, cl: number): PolicyInput => ({ c, cl, risk: 'low', clearance: 'not-needed' });

  it('maps each state to its way of working and explaining', () => {
    const seen = ([[0.9, 0.1], [0.9, 0.9], [0.1, 0.1], [0.1, 0.9]] as const).map(([c, cl]) => {
      const { mode, explanation } = control('adaptive', input(c, cl), DEFAULT_CONFIG);
      return [mode, explanation];
    });
    expect(seen).toEqual([
      ['full', 'status'],
      ['controlled', 'deferred'],
      ['ask', 'justification'],
      ['stop', 'none'],
    ]);
  });

  it('Baseline 1 is always autonomous and explains on demand', () => {
    for (const c of [0.1, 0.9]) {
      expect(control('static', input(c, 0.9), DEFAULT_CONFIG)).toMatchObject({ mode: 'full', explanation: 'on-demand', state: null });
    }
  });

  it('Baseline 2 always asks, gives details only for low C and ignores CL', () => {
    for (const cl of [0, 1]) {
      expect(control('rules', input(0.9, cl), DEFAULT_CONFIG)).toMatchObject({ mode: 'ask', explanation: 'status' });
      expect(control('rules', input(0.6, cl), DEFAULT_CONFIG)).toMatchObject({ mode: 'ask', explanation: 'justification' });
    }
  });

  it('A = 0.5·C − 0.5·CL', () => expect(autonomyIndex(0.8, 0.3, DEFAULT_CONFIG.autonomyIndex)).toBeCloseTo(0.25));
});
