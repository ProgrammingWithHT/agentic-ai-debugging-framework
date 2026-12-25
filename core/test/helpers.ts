import { loadPyodide } from 'pyodide';
import {
  BASELINES,
  CognitiveLoadMonitor,
  DEFAULT_CONFIG,
  DebugRun,
  PythonRunner,
  RepairAgent,
  taskById,
  type Answers,
  type PyodideLike,
  type Question,
  type RunOptions,
  type RunSnapshot,
  type Sandbox,
} from '../src/index';

let runner: Promise<PythonRunner> | undefined;

/** Real CPython, shared by all tests of a file. */
export const sandbox: Sandbox = {
  async check(files, dirs) {
    runner ??= loadPyodide().then((pyodide) => new PythonRunner(pyodide as unknown as PyodideLike));
    return (await runner).check(files, dirs);
  },
};

/** A clock that only moves when a test says so. */
export class Clock {
  now = 0;
  read = () => this.now;
  tick(seconds: number) {
    this.now += seconds * 1000;
  }
}

export const calm = (clock: Clock) => {
  const load = new CognitiveLoadMonitor(DEFAULT_CONFIG.cognitiveLoad, BASELINES.intermediate);
  load.read(clock.now);
  return load;
};

/** Someone who clicks a lot, makes mistakes and goes back and forth. */
export const overloaded = (clock: Clock) => {
  const load = calm(clock);
  for (let i = 0; i < 80; i++) {
    clock.tick(0.5);
    load.record('action', clock.now);
    if (i % 16 === 0) load.record('error', clock.now);
    if (i % 12 === 0) load.record('backtrack', clock.now);
    load.read(clock.now);
  }
  return load;
};

export type Script = { [K in keyof Answers]?: Answers[K][] };

/** Starts a run and answers its questions from a script. Unscripted questions fail the test. */
export async function play(id: string, script: Script, options: Partial<RunOptions> & { clock?: never; at?: Clock } = {}) {
  const clock = options.at ?? new Clock();
  const { at: _, ...rest } = options;
  const run = new DebugRun({
    task: taskById(id)!,
    agent: new RepairAgent(),
    sandbox,
    config: DEFAULT_CONFIG,
    condition: 'adaptive',
    load: calm(clock),
    history: {},
    ...rest,
    clock: clock.read,
  });
  const asked: Question[] = [];
  /** What the screen showed at the moment of each question. */
  const views: RunSnapshot[] = [];
  const left = structuredClone(script) as Record<string, string[] | undefined>;
  let failure: Error | null = null;
  const outcome = await new Promise<Awaited<ReturnType<DebugRun['start']>>>((resolve, reject) => {
    let last: Question | null = null;
    run.subscribe(() => {
      const { question } = run.getSnapshot();
      if (!question || question === last || failure) return;
      last = question;
      asked.push(question);
      views.push(run.getSnapshot());
      queueMicrotask(() => {
        clock.tick(4);
        const next = left[question.kind]?.shift();
        if (!next) {
          failure = new Error(`No answer for "${question.kind}" (${JSON.stringify(question)})`);
          reject(failure);
          return;
        }
        run.answer(question.kind, next as never);
      });
    });
    run.start().then(resolve, reject);
  });
  return { run, outcome, asked, views, snapshot: run.getSnapshot() };
}
