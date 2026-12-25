/**
 * The two dashed loops of the diagram.
 *
 * Dynamic Feedback Loop        what happened to a proposal goes back to the agent
 *                              side: Ac learns from the result.
 * Telemetry & post-task data   how the person worked goes back to the user side:
 *                              the baseline for H is fitted to their own pace.
 *
 * NASA-TLX and trust ratings are post-task data for evaluation. They are stored
 * with the observation and never change an estimate.
 */
import type { AgentHistory } from './estimators/confidence';
import { BASELINES, type LoadBaseline } from './estimators/cognitiveLoad';
import type { RunOutcome } from './run';
import type { Category, Expertise } from './types';
import { median } from './util/math';

export interface FeedbackState {
  history: AgentHistory;
  /** The person's usual seconds between question and answer, newest last. */
  latencies: number[];
}

export const emptyFeedback = (): FeedbackState => ({ history: {}, latencies: [] });

export function learnOutcome(state: FeedbackState, category: Category, solved: boolean): FeedbackState {
  const old = state.history[category] ?? { solved: 0, total: 0 };
  return {
    ...state,
    history: { ...state.history, [category]: { solved: old.solved + (solved ? 1 : 0), total: old.total + 1 } },
  };
}

/**
 * Feeds a finished task back. Every proposal counts for Ac, because Ac is about the
 * agent and not about how the task ended. Planted faults of the study do not count,
 * and neither does a run with simulated telemetry.
 */
export function learnRun(
  state: FeedbackState,
  category: Category,
  outcome: RunOutcome,
  latencies: number[],
): FeedbackState {
  if (outcome.synthetic) return state;
  const learned = outcome.proposals
    .filter((proposal) => !proposal.seeded)
    .reduce((next, proposal) => learnOutcome(next, category, proposal.correct ?? proposal.accepted), state);
  return learnPace(learned, latencies);
}

export function learnPace(state: FeedbackState, latencies: number[]): FeedbackState {
  return { ...state, latencies: [...state.latencies, ...latencies].slice(-30) };
}

/** Starts from the expertise level. From three answers on, H is measured against the person's own median. */
export function baselineFor(expertise: Expertise, state: FeedbackState): LoadBaseline {
  const base = BASELINES[expertise];
  if (state.latencies.length < 3) return base;
  const usual = Math.min(40, Math.max(3, median(state.latencies)));
  return { ...base, h: [usual, usual * 6] };
}
