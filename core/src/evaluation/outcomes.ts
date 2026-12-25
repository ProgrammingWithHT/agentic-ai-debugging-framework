/** Evaluation Outcomes: the six measures in the bottom row of the diagram, per condition. */
import type { AuditEntry } from '../audit';
import type { RunOutcome } from '../run';
import type { Category, Condition, Expertise } from '../types';
import { mean, sd } from '../util/math';
import type { TlxAnswers } from './questionnaires';
import { rawTlx } from './questionnaires';
import { trustCalibrationIndex } from './trust';

/** One finished study task. 12 participants × 3 conditions × 3 tasks = 108 of these. */
export interface Observation {
  id: string;
  /** A number, never a name. */
  participant: number;
  expertise: Expertise;
  condition: Condition;
  /** Position of the condition (1 to 3) and of the task in it (1 to 3). */
  block: number;
  position: number;
  task: string;
  category: Category;
  agent: string;
  seeded: boolean;
  finishedAt: string;
  outcome: RunOutcome;
  tlx: TlxAnswers;
  audit: AuditEntry[];
}

/** Trust and satisfaction answers, given once after each condition. */
export interface ConditionRating {
  id: string;
  participant: number;
  condition: Condition;
  /** Answers from 1 to 5, in the order of the statements. */
  trust: number[];
  satisfaction: number[];
  /** 0 to 100. */
  uts: number;
  uss: number;
  finishedAt: string;
}

export interface Dataset {
  observations: Observation[];
  ratings: ConditionRating[];
}

export interface MeasureInfo {
  id: 'ta' | 'tct' | 'hif' | 'uts' | 'uss' | 'tlx';
  name: string;
  short: string;
  unit: string;
  better: 'higher' | 'lower';
  max?: number;
  digits: number;
}

export const MEASURES: MeasureInfo[] = [
  { id: 'ta', name: 'Task Accuracy', short: 'TA', unit: '%', better: 'higher', max: 100, digits: 0 },
  { id: 'tct', name: 'Task Completion Time', short: 'TCT', unit: 'min', better: 'lower', digits: 1 },
  { id: 'hif', name: 'Human Intervention Frequency', short: 'HIF', unit: 'per task', better: 'lower', digits: 1 },
  { id: 'uts', name: 'User Trust Score', short: 'UTS', unit: '/ 100', better: 'higher', max: 100, digits: 0 },
  { id: 'uss', name: 'User Satisfaction Score', short: 'USS', unit: '/ 100', better: 'higher', max: 100, digits: 0 },
  { id: 'tlx', name: 'NASA-TLX Workload', short: 'NASA-TLX', unit: '/ 100', better: 'lower', max: 100, digits: 0 },
];

export interface Summary {
  n: number;
  mean: number;
  sd: number;
  /** One value per participant, which is what mean and SD are taken over. */
  values: { participant: number; value: number }[];
}

export const CONDITIONS: Condition[] = ['static', 'rules', 'adaptive'];

/**
 * Each participant's tasks are averaged first. Mean and SD are then taken over
 * participants, because three tasks by one person are not three independent people.
 */
export function summarise(data: Dataset, condition: Condition, measure: MeasureInfo['id']): Summary {
  const byPerson = new Map<number, number[]>();
  const add = (participant: number, value: number) =>
    byPerson.set(participant, [...(byPerson.get(participant) ?? []), value]);

  if (measure === 'uts' || measure === 'uss') {
    for (const rating of data.ratings) if (rating.condition === condition) add(rating.participant, rating[measure]);
  } else {
    for (const item of data.observations) {
      if (item.condition !== condition) continue;
      const { outcome } = item;
      add(
        item.participant,
        {
          ta: outcome.status === 'solved' ? 100 : 0,
          tct: outcome.seconds / 60,
          hif: outcome.interventions,
          tlx: rawTlx(item.tlx),
        }[measure],
      );
    }
  }
  const values = [...byPerson].map(([participant, list]) => ({ participant, value: mean(list) })).sort((a, b) => a.participant - b.participant);
  const plain = values.map((entry) => entry.value);
  return { n: plain.length, mean: mean(plain), sd: sd(plain), values };
}

/** Supporting measures from the thesis: Trust Calibration Index and Autonomy Index. */
export function supporting(data: Dataset, condition: Condition): { tci: number; events: number; autonomy: number; cl: number } {
  const proposals = data.observations.filter((o) => o.condition === condition).flatMap((o) => o.outcome.proposals);
  const labels = proposals.flatMap((p) => (p.trust ? [p.trust] : []));
  return {
    tci: trustCalibrationIndex(labels),
    events: labels.length,
    autonomy: mean(proposals.map((p) => p.a)),
    cl: mean(proposals.map((p) => p.cl)),
  };
}
