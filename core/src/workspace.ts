import type { FileEdit, FileMap } from './types';
import { changedLines, diffLines } from './util/diff';

export type Author = 'agent' | 'human';

export function applyEdits(files: FileMap, edits: FileEdit[]): FileMap {
  const next = { ...files };
  for (const edit of edits) {
    if (edit.after === null) delete next[edit.path];
    else next[edit.path] = edit.after;
  }
  return next;
}

export const editSize = (edits: FileEdit[]): number =>
  edits.reduce((sum, edit) => sum + changedLines(diffLines(edit.before, edit.after)), 0);

/** The user's files. Every change is recorded, so every change can be undone. */
export class Workspace {
  #files: FileMap;
  #undo: { files: FileMap; author: Author }[] = [];
  /** When each file last changed, as a counter, and who changed it. */
  #changes = new Map<string, { at: number; author: Author }>();
  #clock = 0;

  constructor(files: FileMap) {
    this.#files = { ...files };
  }

  get files(): FileMap {
    return this.#files;
  }

  get now(): number {
    return this.#clock;
  }

  get canUndo(): boolean {
    return this.#undo.length > 0;
  }

  /** Who made the change that `undo` would take back. */
  get lastAuthor(): Author | null {
    return this.#undo.at(-1)?.author ?? null;
  }

  apply(edits: FileEdit[], author: Author): void {
    this.#undo.push({ files: this.#files, author });
    this.#files = applyEdits(this.#files, edits);
    this.#clock++;
    for (const edit of edits) this.#changes.set(edit.path, { at: this.#clock, author });
  }

  write(path: string, content: string, author: Author): void {
    const before = this.#files[path] ?? null;
    if (before === content) return;
    this.apply([{ path, before, after: content }], author);
  }

  /** Puts the files back as they were before the last change. */
  undo(): boolean {
    const last = this.#undo.pop();
    if (!last) return false;
    this.#files = last.files;
    this.#clock++;
    return true;
  }

  /** Files a person changed after `since`. The agent has not seen those edits yet. */
  changedByHumanSince(since: number): string[] {
    return [...this.#changes].filter(([, c]) => c.author === 'human' && c.at > since).map(([path]) => path);
  }
}
