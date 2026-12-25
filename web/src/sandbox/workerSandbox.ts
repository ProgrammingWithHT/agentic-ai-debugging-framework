import type { CheckReport, FileMap, Sandbox } from '@aadf/core';
import type { FromWorker, ToWorker } from './python.worker';

export type SandboxState = { status: 'idle' | 'ready' } | { status: 'loading'; share: number } | { status: 'failed'; message: string };

const LIMIT_SECONDS = 20;

/** What a person sees when their code never ends. */
const endless = (dirs: string[]): CheckReport => ({
  tests: [
    {
      id: `${dirs[0]}:timeout`,
      module: dirs[0]!,
      name: 'the checks finish',
      status: 'error',
      error: {
        type: 'Timeout',
        message: `The checks ran for more than ${LIMIT_SECONDS} seconds and were stopped. The code may contain an endless loop.`,
        frames: [],
        trace: '',
      },
    },
  ],
  syntax: [],
  output: '',
  seconds: LIMIT_SECONDS,
});

export class WorkerSandbox implements Sandbox {
  state: SandboxState = { status: 'idle' };
  #worker: Worker | null = null;
  #ready: Promise<void> | null = null;
  #waiting = new Map<number, { done(report: CheckReport): void; fail(error: Error): void }>();
  #next = 0;
  #listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getState = () => this.state;

  #set(state: SandboxState): void {
    this.state = state;
    for (const listener of this.#listeners) listener();
  }

  /** Downloads and starts Python. Safe to call more than once. */
  start(): Promise<void> {
    this.#ready ??= new Promise<void>((resolve, reject) => {
      this.#set({ status: 'loading', share: 0 });
      const worker = new Worker(new URL('./python.worker.ts', import.meta.url), { type: 'module' });
      this.#worker = worker;
      const failed = (message: string) => {
        this.#set({ status: 'failed', message });
        this.#ready = null;
        reject(new Error(`Python could not start: ${message}`));
      };
      worker.onerror = (event) => failed(event.message || 'the browser blocked it');
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        switch (data.type) {
          case 'progress':
            return this.#set({ status: 'loading', share: data.share });
          case 'ready':
            this.#set({ status: 'ready' });
            return resolve();
          case 'failed':
            return failed(data.message);
          case 'report':
            this.#waiting.get(data.id)?.done(data.report);
            break;
          case 'error':
            this.#waiting.get(data.id)?.fail(new Error(data.message));
        }
        this.#waiting.delete(data.id);
      };
      this.#send({ type: 'start', base: new URL('py/', document.baseURI).href });
    });
    return this.#ready;
  }

  #send(message: ToWorker): void {
    this.#worker?.postMessage(message);
  }

  async check(files: FileMap, dirs: string[] = ['tests']): Promise<CheckReport> {
    await this.start();
    const id = ++this.#next;
    return new Promise<CheckReport>((resolve, reject) => {
      const timer = setTimeout(() => {
        // Python cannot be interrupted, so the whole thread goes and a new one starts.
        this.#worker?.terminate();
        this.#waiting.clear();
        this.#ready = null;
        void this.start().catch(() => {});
        resolve(endless(dirs));
      }, LIMIT_SECONDS * 1000);
      const settle = <T,>(next: (value: T) => void) => (value: T) => {
        clearTimeout(timer);
        next(value);
      };
      this.#waiting.set(id, { done: settle(resolve), fail: settle(reject) });
      this.#send({ type: 'check', id, files, dirs });
    });
  }
}

export const sandbox = new WorkerSandbox();
