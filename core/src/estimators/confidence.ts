/**
 * Confidence Estimator (C)
 *
 *   C = w1·Ac + w2·Cs + w3·Ma
 *
 * Ac  Historical Accuracy        how often this agent solved this kind of task
 * Cs  Contextual Stability       whether the agent's picture of the code still holds
 * Ma  Model/Checker Agreement    whether model paths and real checks back this fix
 *
 * C is an operating signal for the policy engine. It is not a probability that
 * the fix is right; outcomes are compared with it later (see evaluation/trust.ts).
 */
import type { FrameworkConfig } from '../config';
import type { Category } from '../types';
import { clamp01 } from '../util/math';
import type { CheckerVerdict } from '../verification';

/** Logged outcomes per task category. */
export type AgentHistory = Partial<Record<Category, { solved: number; total: number }>>;

export interface ContextSignals {
  /** Files in the proposal that a person edited after the agent read them. */
  staleFiles: number;
  proposalFiles: number;
  /** Proposals in this task that were rejected, blocked or failed. */
  failedAttempts: number;
  /** The checks now fail in another way than they did at the start. */
  errorDrift: boolean;
  toolCalls: number;
  toolErrors: number;
}

export interface ConfidenceEstimate {
  value: number;
  ac: number;
  cs: number;
  ma: number;
  /** Logged outcomes behind Ac. 0 means Ac is still the neutral starting value. */
  samples: number;
  notes: string[];
  /** Set when the seeded-error protocol fixed the reported value. */
  seeded?: true;
}

export function historicalAccuracy(
  history: AgentHistory,
  category: Category,
  prior: FrameworkConfig['confidence']['prior'],
): { value: number; samples: number } {
  const { solved, total } = history[category] ?? { solved: 0, total: 0 };
  return {
    value: (solved + prior.mean * prior.strength) / (total + prior.strength),
    samples: total,
  };
}

export function contextualStability(
  context: ContextSignals,
  weights: FrameworkConfig['confidence']['instability'],
): number {
  const stale = context.proposalFiles ? context.staleFiles / context.proposalFiles : 0;
  const retries = Math.min(1, context.failedAttempts / 2);
  const toolErrors = context.toolCalls ? context.toolErrors / context.toolCalls : 0;
  return clamp01(
    1 -
      weights.staleRead * stale -
      weights.retry * retries -
      weights.errorDrift * (context.errorDrift ? 1 : 0) -
      weights.toolError * toolErrors,
  );
}

/**
 * The model says "this fixes it". Do real checks agree?
 *
 * The checker's vote is the share of failing checks that the fix turns green. It
 * is 0 when no check reproduces the problem, when the code does not compile, or
 * when something that worked stops working: then nothing backs the model's claim.
 */
export function modelCheckerAgreement(modelAgreement: number, verdict: CheckerVerdict): number {
  const confirmed = verdict.compiles && !verdict.regressions.length ? (verdict.fixedShare ?? 0) : 0;
  return clamp01((clamp01(modelAgreement) + confirmed) / 2);
}

export function estimateConfidence(
  input: {
    history: AgentHistory;
    category: Category;
    context: ContextSignals;
    modelAgreement: number;
    verdict: CheckerVerdict;
  },
  config: FrameworkConfig['confidence'],
): ConfidenceEstimate {
  const { value: ac, samples } = historicalAccuracy(input.history, input.category, config.prior);
  const cs = contextualStability(input.context, config.instability);
  const ma = modelCheckerAgreement(input.modelAgreement, input.verdict);
  const { weights } = config;

  const notes: string[] = [];
  if (!samples) notes.push('No track record for this kind of task yet');
  if (input.verdict.fixedShare === null) notes.push('No check reproduces the problem');
  if (input.verdict.regressions.length) notes.push('The fix breaks a check that passed before');
  if (!input.verdict.compiles) notes.push('The changed code does not compile');
  if (input.context.staleFiles) notes.push('You edited a file after the agent read it');
  if (input.context.failedAttempts) notes.push('An earlier proposal did not work out');

  return { value: clamp01(weights.ac * ac + weights.cs * cs + weights.ma * ma), ac, cs, ma, samples, notes };
}
