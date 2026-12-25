/**
 * Cognitive Load Estimator (CL)
 *
 *   CL = wF·F + wE·E + wB·B + wH·H
 *
 * F  interaction Frequency   actions per minute
 * E  Errors and overrides    failed manual checks, rejected or undone agent work
 * B  Backtracking            undo, and going back to what was open a moment ago
 * H  Hesitation              seconds between a question and the answer
 *
 * The diagram names F, E, B and H without defining them. This reading matches the
 * four telemetry signals in the thesis: interaction frequency, intervention or
 * override activity, task-state progression and response latency.
 *
 * CL is a proxy built from behaviour in this window. NASA-TLX is never an input
 * here: the diagram marks it "for evaluation only".
 */
import type { FrameworkConfig } from '../config';
import type { Expertise } from '../types';
import { clamp01, normalise } from '../util/math';

export type TelemetryKind = 'action' | 'error' | 'override' | 'backtrack' | 'hesitation';

export interface TelemetryEvent {
  /** Milliseconds, on the same clock as the `now` passed to `read`. */
  at: number;
  kind: TelemetryKind;
  /** Length in seconds, for `hesitation`. */
  seconds?: number;
  /** Made by the "simulate a busy user" switch, not by a person. */
  synthetic?: boolean;
}

/** The range [calm, overloaded] that each signal is normalised onto. */
export interface LoadBaseline {
  f: [number, number];
  e: [number, number];
  b: [number, number];
  h: [number, number];
}

/** Starting ranges by expertise level. The feedback loop then fits H to the person. */
export const BASELINES: Record<Expertise, LoadBaseline> = {
  novice: { f: [10, 60], e: [0, 4], b: [0, 5], h: [10, 75] },
  intermediate: { f: [12, 72], e: [0, 3], b: [0, 4], h: [7, 60] },
  expert: { f: [15, 90], e: [0, 3], b: [0, 4], h: [5, 45] },
};

export interface LoadEstimate {
  value: number;
  f: number;
  e: number;
  b: number;
  h: number;
  /** `prior`: too little telemetry yet. `fallback`: the monitor stopped working. */
  source: 'telemetry' | 'prior' | 'fallback';
  synthetic: boolean;
}

/** Collects telemetry and turns it into CL. Holds no text and no keystrokes, only counts. */
export class CognitiveLoadMonitor {
  #events: TelemetryEvent[] = [];
  #smooth: { at: number; value: number } | null = null;
  #questionSince: number | null = null;
  #visited: { place: string; at: number }[] = [];
  #failed = false;
  /** Every hesitation of this session, for the person's own baseline. */
  readonly latencies: number[] = [];

  constructor(
    private readonly config: FrameworkConfig['cognitiveLoad'],
    public baseline: LoadBaseline,
  ) {}

  record(kind: TelemetryKind, at: number, extra: Partial<TelemetryEvent> = {}): void {
    this.#events.push({ ...extra, kind, at });
    const oldest = at - this.config.windowSeconds * 2000;
    if (this.#events.length > 400) this.#events = this.#events.filter((event) => event.at >= oldest);
  }

  /** Opening A, then B, then A again within 20 seconds counts as going back. */
  visit(place: string, at: number): void {
    const [previous, last] = this.#visited.slice(-2);
    if (last?.place === place) return;
    if (previous?.place === place && at - previous.at < 20_000) this.record('backtrack', at);
    this.#visited = [...this.#visited.slice(-4), { place, at }];
  }

  /**
   * For demonstrations: fills the window with the telemetry of an overloaded person, so
   * that States 2 and 4 can be shown on demand. The events go through the same estimator
   * and are marked, and a run that used them is never counted as data.
   */
  simulate(on: boolean, at: number): void {
    const wasOn = this.#events.some((event) => event.synthetic);
    this.#events = this.#events.filter((event) => !event.synthetic);
    if (!on) return;
    const spread = (kind: TelemetryKind, count: number, extra: Partial<TelemetryEvent> = {}) => {
      for (let i = 0; i < count; i++) {
        this.#events.push({ ...extra, kind, synthetic: true, at: at - (i * this.config.windowSeconds * 900) / count });
      }
    };
    spread('action', Math.ceil((this.baseline.f[1] * this.config.windowSeconds) / 60));
    spread('error', Math.ceil(this.baseline.e[1] * 0.7));
    spread('backtrack', Math.ceil(this.baseline.b[1] * 0.7));
    spread('hesitation', 1, { seconds: this.baseline.h[1] * 0.8 });
    if (!wasOn) this.#smooth = null;
  }

  questionShown(at: number): void {
    this.#questionSince = at;
  }

  questionAnswered(at: number): number {
    const seconds = this.#questionSince === null ? 0 : (at - this.#questionSince) / 1000;
    this.#questionSince = null;
    if (seconds > 0) {
      this.latencies.push(seconds);
      this.record('hesitation', at, { seconds });
    }
    return seconds;
  }

  /** Call when telemetry can no longer be trusted. CL then falls back to a cautious value. */
  fail(): void {
    this.#failed = true;
  }

  read(now: number): LoadEstimate {
    if (this.#failed) {
      return { value: this.config.fallback, f: 0, e: 0, b: 0, h: 0, source: 'fallback', synthetic: false };
    }
    const { weights, windowSeconds, smoothingSeconds, prior } = this.config;
    const recent = this.#events.filter((event) => event.at > now - windowSeconds * 1000 && event.at <= now);
    const count = (...kinds: TelemetryKind[]) => recent.filter((event) => kinds.includes(event.kind)).length;

    const waiting = this.#questionSince === null ? 0 : (now - this.#questionSince) / 1000;
    const hesitation = Math.max(waiting, ...recent.map((event) => event.seconds ?? 0));
    const f = normalise((count('action') * 60) / windowSeconds, ...this.baseline.f);
    const e = normalise(count('error', 'override'), ...this.baseline.e);
    const b = normalise(count('backtrack'), ...this.baseline.b);
    const h = normalise(hesitation, ...this.baseline.h);
    const measured = clamp01(weights.f * f + weights.e * e + weights.b * b + weights.h * h);

    // With only a few events the starting value still counts for most of the result.
    const evidence = Math.min(1, recent.length / 5);
    const target = prior * (1 - evidence) + measured * evidence;
    if (this.#smooth) {
      const elapsed = Math.max(0, now - this.#smooth.at) / 1000;
      const keep = Math.exp(-elapsed / smoothingSeconds);
      this.#smooth = { at: now, value: target + (this.#smooth.value - target) * keep };
    } else {
      this.#smooth = { at: now, value: target };
    }
    return {
      value: clamp01(this.#smooth.value),
      f,
      e,
      b,
      h,
      source: evidence < 1 ? 'prior' : 'telemetry',
      synthetic: recent.some((event) => event.synthetic),
    };
  }
}
