/** Runs Python in its own thread. It can be ended at any time, for example when code never stops. */
import { PythonRunner, type PyodideLike } from '@aadf/core/sandbox';
import type { FileMap } from '@aadf/core';
import { zip } from './zip';

export type ToWorker = { type: 'start'; base: string } | { type: 'check'; id: number; files: FileMap; dirs?: string[] };
export type FromWorker =
  | { type: 'progress'; share: number }
  | { type: 'ready' }
  | { type: 'failed'; message: string }
  | { type: 'report'; id: number; report: ReturnType<PythonRunner['check']> }
  | { type: 'error'; id: number; message: string };

const post = (message: FromWorker) => self.postMessage(message);
let runner: PythonRunner | null = null;

/** Counts the bytes that arrive, so that the page can show how far the download is. */
function countDownloads(base: string, sizes: Record<string, number>): void {
  const total = sizes['pyodide.asm.wasm']! + sizes['stdlib.json']!;
  const plain = self.fetch.bind(self);
  let loaded = 0;
  let shown = 0;
  self.fetch = async (input, init) => {
    const response = await plain(input, init);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!response.ok || !response.body || !url.startsWith(base) || !/\.(wasm|json)$/.test(url)) return response;
    const counted = response.body.pipeThrough(
      new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
        transform(chunk, controller) {
          loaded += chunk.length;
          const share = Math.min(1, loaded / total);
          if (share - shown > 0.01) post({ type: 'progress', share: (shown = share) });
          controller.enqueue(chunk);
        },
      }),
    );
    return new Response(counted, { status: response.status, headers: response.headers });
  };
}

async function start(base: string): Promise<void> {
  const sizes = (await (await fetch(`${base}sizes.json`)).json()) as Record<string, number>;
  countDownloads(base, sizes);
  const [module, library] = await Promise.all([
    import(/* @vite-ignore */ `${base}pyodide.mjs`) as Promise<{ loadPyodide(options: object): Promise<PyodideLike> }>,
    fetch(`${base}stdlib.json`).then((response) => response.json() as Promise<Record<string, string>>),
  ]);
  const stdLibURL = URL.createObjectURL(zip(library));
  // Code under test sees this empty object where Python normally offers the browser.
  const pyodide = await module.loadPyodide({ indexURL: base, stdLibURL, jsglobals: Object.create(null) });
  URL.revokeObjectURL(stdLibURL);
  pyodide.runPython(CLOSE_PYTHON);
  runner = new PythonRunner(pyodide);
  closeWorker();
}

/**
 * Python is running, so this thread needs no network or storage any more. Without them,
 * code that finds some other way out of Python still has nowhere to go.
 */
function closeWorker(): void {
  const names = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'BroadcastChannel', 'Worker', 'indexedDB', 'caches', 'importScripts'];
  for (const name of names) {
    for (let owner: object | null = self; owner; owner = Object.getPrototypeOf(owner) as object | null) {
      if (Object.hasOwn(owner, name)) Object.defineProperty(owner, name, { value: undefined, configurable: false });
    }
  }
  // Function.constructor would turn text into JavaScript.
  for (const sample of [function () {}, async function () {}, function* () {}, async function* () {}]) {
    Object.defineProperty(Object.getPrototypeOf(sample), 'constructor', { value: undefined, configurable: false });
  }
}

/** Python's own ways to the page. */
const CLOSE_PYTHON = `
import sys
for name in ("pyodide_js", "pyodide.http", "pyodide.code", "pyodide_http"):
    sys.modules[name] = None
import pyodide
for name in ("http", "code"):
    pyodide.__dict__.pop(name, None)
`;

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'start') {
    try {
      await start(data.base);
      post({ type: 'ready' });
    } catch (error) {
      post({ type: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  try {
    post({ type: 'report', id: data.id, report: runner!.check(data.files, data.dirs) });
  } catch (error) {
    post({ type: 'error', id: data.id, message: error instanceof Error ? error.message : String(error) });
  }
};
