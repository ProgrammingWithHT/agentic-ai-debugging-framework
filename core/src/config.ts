/**
 * Every number the framework uses, in one place.
 *
 * The confidence and cognitive-load thresholds are the ones printed in the
 * diagram. Weights are equal, as in the thesis. The rest are design choices of
 * this prototype and are marked as such.
 */
export interface FrameworkConfig {
  confidence: {
    /** C = w1·Ac + w2·Cs + w3·Ma, with the weights adding up to 1. */
    weights: { ac: number; cs: number; ma: number };
    /** Diagram: C ≥ 0.7 is high. */
    threshold: number;
    /**
     * Design choice. With no history, Ac starts exactly at the threshold, so a
     * new agent neither gains nor loses autonomy. `strength` is how many logged
     * outcomes that starting value is worth.
     */
    prior: { mean: number; strength: number };
    /** Design choice. How much each kind of instability takes off Cs. */
    instability: { staleRead: number; retry: number; errorDrift: number; toolError: number };
  };
  cognitiveLoad: {
    /** CL = wF·F + wE·E + wB·B + wH·H. */
    weights: { f: number; e: number; b: number; h: number };
    /** Diagram: CL ≥ 0.5 is high. */
    threshold: number;
    /** Design choice. Seconds of telemetry that count towards CL. */
    windowSeconds: number;
    /** Design choice. Time constant of the smoothing, in seconds. */
    smoothingSeconds: number;
    /** Design choice. Starting value until there is telemetry to go on. */
    prior: number;
    /** Thesis, Table II: a conservative default when the monitor fails. */
    fallback: number;
  };
  risk: {
    /** Design choice. R = L × I counts as high from here. */
    threshold: number;
  };
  /** Thesis: A = α·C − β·CL. Logged for analysis, never used to decide. */
  autonomyIndex: { alpha: number; beta: number };
  /** Design choice. What "controlled" means in State 2. */
  controlled: { maxFiles: number; maxChangedLines: number };
  /** Design choice. Proposals per task before the agent hands over. */
  maxAttempts: number;
}

export const DEFAULT_CONFIG: FrameworkConfig = {
  confidence: {
    weights: { ac: 1 / 3, cs: 1 / 3, ma: 1 / 3 },
    threshold: 0.7,
    prior: { mean: 0.7, strength: 10 },
    instability: { staleRead: 0.35, retry: 0.25, errorDrift: 0.25, toolError: 0.15 },
  },
  cognitiveLoad: {
    weights: { f: 0.25, e: 0.25, b: 0.25, h: 0.25 },
    threshold: 0.5,
    windowSeconds: 60,
    smoothingSeconds: 8,
    prior: 0.2,
    fallback: 0.5,
  },
  risk: { threshold: 0.3 },
  autonomyIndex: { alpha: 0.5, beta: 0.5 },
  controlled: { maxFiles: 2, maxChangedLines: 40 },
  maxAttempts: 3,
};

/** The confidence value that deep seeded faults report (thesis, section VII.F). */
export const SEEDED_DEEP_CONFIDENCE = 0.85;
