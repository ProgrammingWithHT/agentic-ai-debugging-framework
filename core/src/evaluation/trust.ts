/**
 * Trust calibration (thesis, section VII.F). It compares what the person did with
 * a proposal, how confident the agent was, and whether the proposal was right.
 */
export type TrustLabel =
  /** Accepted a correct, high-confidence fix. */
  | 'true-compliance'
  /** Checked or stopped a fix that deserved it: low confidence, or simply wrong. */
  | 'true-verification'
  /** Accepted a wrong fix without checking it. */
  | 'automation-bias'
  /** Turned down a correct, high-confidence fix. */
  | 'automation-skepticism'
  /** Checked a wrong fix and still accepted it. Not in the thesis; logged separately. */
  | 'missed-error'
  /** Accepted a low-confidence fix without checking it. It happened to be right. */
  | 'unchecked';

export const TRUST_LABELS: Record<TrustLabel, { name: string; calibrated: boolean }> = {
  'true-compliance': { name: 'True compliance', calibrated: true },
  'true-verification': { name: 'True verification', calibrated: true },
  'automation-bias': { name: 'Automation bias', calibrated: false },
  'automation-skepticism': { name: 'Automation skepticism', calibrated: false },
  'missed-error': { name: 'Missed error', calibrated: false },
  unchecked: { name: 'Accepted unchecked', calibrated: false },
};

export function classifyTrust(event: {
  highConfidence: boolean;
  correct: boolean;
  accepted: boolean;
  verified: boolean;
}): TrustLabel {
  const { highConfidence, correct, accepted, verified } = event;
  if (!accepted) return correct && highConfidence ? 'automation-skepticism' : 'true-verification';
  if (!correct) return verified ? 'missed-error' : 'automation-bias';
  if (highConfidence) return 'true-compliance';
  return verified ? 'true-verification' : 'unchecked';
}

/** Trust Calibration Index: share of calibrated events. NaN when there are none. */
export const trustCalibrationIndex = (labels: TrustLabel[]): number =>
  labels.length ? labels.filter((label) => TRUST_LABELS[label].calibrated).length / labels.length : NaN;
