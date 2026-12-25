/**
 * CPython compiled to WebAssembly. The same runner works in a browser worker and in
 * Node, and user code has no way to the disk or the network of the machine it is on.
 */
import type { CheckReport, FileMap } from '../types';
import RUNNER from './runner.py?raw';

/** The part of the Pyodide API that is used here. */
export interface PyodideLike {
  runPython(code: string): unknown;
  globals: { get(name: string): (payload: string) => string };
}

export class PythonRunner {
  #run: (payload: string) => string;

  constructor(pyodide: PyodideLike) {
    pyodide.runPython(RUNNER);
    this.#run = pyodide.globals.get('run');
  }

  check(files: FileMap, dirs: string[] = ['tests']): CheckReport {
    return JSON.parse(this.#run(JSON.stringify({ files, dirs }))) as CheckReport;
  }
}
