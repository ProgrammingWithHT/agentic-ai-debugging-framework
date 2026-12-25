/**
 * What the agent may do and what the person gets to see, for each of the three
 * study conditions. `adaptive` is the framework in the diagram. The two baselines
 * come from section VII.G of the thesis.
 */
import type { FrameworkConfig } from '../config';
import type { Condition } from '../types';
import { decide, type PolicyInput, type PolicyState } from './engine';

/** How the change is carried out. */
export type ExecutionMode = 'full' | 'controlled' | 'ask' | 'stop';

/** How much is explained, and when. */
export type Explanation =
  | 'status' // one line
  | 'deferred' // nothing now, a summary afterwards
  | 'justification' // short reasons, before the change
  | 'on-demand' // nothing until the person asks
  | 'none';

export interface ControlDecision {
  mode: ExecutionMode;
  explanation: Explanation;
  /** Policy state 1 to 4. `null` in the baselines, which have no states. */
  state: PolicyState | null;
  rule: string;
}

const BY_STATE: Record<PolicyState, Pick<ControlDecision, 'mode' | 'explanation'>> = {
  1: { mode: 'full', explanation: 'status' },
  2: { mode: 'controlled', explanation: 'deferred' },
  3: { mode: 'ask', explanation: 'justification' },
  4: { mode: 'stop', explanation: 'none' },
};

export function control(condition: Condition, input: PolicyInput, config: FrameworkConfig): ControlDecision {
  switch (condition) {
    case 'static':
      return {
        mode: 'full',
        explanation: 'on-demand',
        state: null,
        rule: 'Baseline 1: always autonomous, explains only when asked',
      };
    case 'rules': {
      const low = input.c < config.confidence.threshold;
      return {
        mode: 'ask',
        explanation: low ? 'justification' : 'status',
        state: null,
        rule: `Baseline 2: every step needs approval, details only when C < ${config.confidence.threshold}`,
      };
    }
    case 'adaptive': {
      const { state, rule } = decide(input, config);
      return { ...BY_STATE[state], state, rule };
    }
  }
}

/** Only the framework has the high-risk verification gate. The baselines do not. */
export const hasRiskGate = (condition: Condition): boolean => condition === 'adaptive';
