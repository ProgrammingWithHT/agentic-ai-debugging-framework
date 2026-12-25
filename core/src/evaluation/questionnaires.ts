/**
 * Post-task and post-condition questions.
 *
 * NASA-TLX is a public instrument. The trust and satisfaction statements are this
 * prototype's own wording and have not been validated. Replace them with the
 * instrument that your ethics approval names before you collect real data.
 */
import { mean } from '../util/math';

export interface TlxScale {
  id: 'mental' | 'physical' | 'temporal' | 'performance' | 'effort' | 'frustration';
  name: string;
  question: string;
  low: string;
  high: string;
}

export const NASA_TLX: TlxScale[] = [
  { id: 'mental', name: 'Mental demand', question: 'How mentally demanding was the task?', low: 'Very low', high: 'Very high' },
  { id: 'physical', name: 'Physical demand', question: 'How physically demanding was the task?', low: 'Very low', high: 'Very high' },
  { id: 'temporal', name: 'Temporal demand', question: 'How hurried or rushed was the pace of the task?', low: 'Very low', high: 'Very high' },
  { id: 'performance', name: 'Performance', question: 'How successful were you in doing what you were asked to do?', low: 'Perfect', high: 'Failure' },
  { id: 'effort', name: 'Effort', question: 'How hard did you have to work to reach your level of performance?', low: 'Very low', high: 'Very high' },
  { id: 'frustration', name: 'Frustration', question: 'How insecure, discouraged, irritated, stressed or annoyed were you?', low: 'Very low', high: 'Very high' },
];

export type TlxAnswers = Record<TlxScale['id'], number>;

/** Raw TLX: the plain mean of the six scales, 0 to 100, without pairwise weights. */
export const rawTlx = (answers: TlxAnswers): number => mean(NASA_TLX.map(({ id }) => answers[id]));

export const LIKERT = ['Strongly disagree', 'Disagree', 'Neither', 'Agree', 'Strongly agree'] as const;

export const TRUST_ITEMS = [
  'I could rely on the fixes of the agent.',
  'I could tell when the agent was not sure.',
  'The agent behaved the way I expected.',
  'I felt safe letting the agent change the code.',
  'I would trust the agent with a similar task again.',
];

export const SATISFACTION_ITEMS = [
  'Working with the agent went smoothly.',
  'I got the right amount of information at the right time.',
  'I stayed in control of the work.',
  'The agent interrupted me only when it mattered.',
  'I would like to work this way again.',
];

/** Turns answers from 1 to 5 into a score from 0 to 100. */
export const likertScore = (answers: number[]): number => ((mean(answers) - 1) / 4) * 100;
