/**
 * Policy Engine: risk-aware decision rules and guardrails.
 *
 *                 CL < 0.5                     CL ≥ 0.5
 *   C ≥ 0.7   State 1 Autonomy             State 2 Controlled Execution
 *   C < 0.7   State 3 Human Verification   State 4 Stop / Escalation
 *
 * R is not a cell of this table. As in the diagram it acts before it: a high-risk
 * change reaches the engine only after a person has approved it as safe.
 */
import type { FrameworkConfig } from '../config';

export type PolicyState = 1 | 2 | 3 | 4;
export type RiskClearance = 'not-needed' | 'approved';

export interface PolicyInput {
  c: number;
  cl: number;
  risk: 'low' | 'high';
  /** `approved` once a person has cleared a high-risk change. */
  clearance: RiskClearance | null;
}

export interface PolicyDecision {
  state: PolicyState;
  /** The rule that fired, ready to show or log. */
  rule: string;
}

export const STATES: Record<PolicyState, { name: string; short: string; when: string }> = {
  1: { name: 'Autonomy', short: 'Full Execution', when: 'C ≥ 0.7, CL < 0.5' },
  2: { name: 'Controlled Execution', short: 'Minimal Interruption', when: 'C ≥ 0.7, CL ≥ 0.5' },
  3: { name: 'Human Verification', short: 'Justification', when: 'C < 0.7, CL < 0.5' },
  4: { name: 'Stop / Escalation', short: 'Expert Review', when: 'C < 0.7, CL ≥ 0.5' },
};

/** Thrown when a high-risk change arrives without a person's approval. */
export class UnclearedRiskError extends Error {
  constructor() {
    super('A high-risk change reached the policy engine without approval');
    this.name = 'UnclearedRiskError';
  }
}

/** Two decimals, but never rounded across the threshold: 0.6996 must not read "0.70 < 0.7". */
export function showAgainst(value: number, threshold: number): string {
  const rounded = value.toFixed(2);
  return Number(rounded) >= threshold !== value >= threshold ? value.toFixed(4) : rounded;
}

export function decide(input: PolicyInput, config: FrameworkConfig): PolicyDecision {
  const { c, cl, risk, clearance } = input;

  // Guardrail: high risk never gets past this point on its own.
  if (risk === 'high' && clearance !== 'approved') throw new UnclearedRiskError();

  // Guardrail: without usable numbers, the safe answer is to stop.
  if (!Number.isFinite(c) || !Number.isFinite(cl)) {
    return { state: 4, rule: 'C or CL is missing, so the agent stops' };
  }

  const sure = c >= config.confidence.threshold;
  const loaded = cl >= config.cognitiveLoad.threshold;
  const state: PolicyState = sure ? (loaded ? 2 : 1) : loaded ? 4 : 3;
  const cText = `C ${showAgainst(c, config.confidence.threshold)} ${sure ? '≥' : '<'} ${config.confidence.threshold}`;
  const clText = `CL ${showAgainst(cl, config.cognitiveLoad.threshold)} ${loaded ? '≥' : '<'} ${config.cognitiveLoad.threshold}`;
  return { state, rule: `${cText} and ${clText}` };
}

/** A = α·C − β·CL. Logged for analysis; `decide` never reads it. */
export const autonomyIndex = (c: number, cl: number, config: FrameworkConfig['autonomyIndex']): number =>
  config.alpha * c - config.beta * cl;
