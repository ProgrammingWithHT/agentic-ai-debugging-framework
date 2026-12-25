/**
 * Study plan (thesis, sections VII.F to VII.I): within-subject, three conditions,
 * three tasks per condition, condition order counterbalanced with a Latin square.
 */
import type { Condition, DebugTask } from '../types';

export const CONDITION_NAMES: Record<Condition, string> = {
  static: 'Baseline 1',
  rules: 'Baseline 2',
  adaptive: 'Proposed',
};

export const CONDITION_DETAILS: Record<Condition, string> = {
  static: 'Static autonomy, explains only when asked',
  rules: 'Fixed rules, every step needs approval',
  adaptive: 'Control allocation by C, CL and R',
};

/** Each condition is first, second and third equally often. */
const ORDERS: Condition[][] = [
  ['static', 'rules', 'adaptive'],
  ['rules', 'adaptive', 'static'],
  ['adaptive', 'static', 'rules'],
];

/** Which of the three parallel task sets goes with which position. */
const SETS = [
  [1, 2, 3],
  [2, 3, 1],
  [3, 1, 2],
];

export interface StudyBlock {
  condition: Condition;
  tasks: { id: string; seeded: boolean }[];
}

/**
 * One task per block starts with a deliberately wrong proposal, so that trust can be
 * observed. Sets 1 and 3 plant a deep fault, set 2 a surface fault.
 */
export const SEEDED_TASKS = new Set(['ten-c', 'dep-b', 'ten-b']);

/**
 * The plan for participant 1, 2, 3 ... Condition order repeats every three people and
 * the pairing of conditions with task sets every nine, so 9 or 18 participants are
 * fully balanced. With 12, condition order is balanced and the pairing nearly so.
 */
export function studyPlan(participant: number, tasks: DebugTask[]): StudyBlock[] {
  const index = Math.max(0, Math.floor(participant) - 1);
  const order = ORDERS[index % 3]!;
  const sets = SETS[Math.floor(index / 3) % 3]!;
  return order.map((condition, position) => ({
    condition,
    tasks: tasks
      .filter((task) => task.set === sets[position])
      .map((task) => ({ id: task.id, seeded: SEEDED_TASKS.has(task.id) && !!task.seeded })),
  }));
}
