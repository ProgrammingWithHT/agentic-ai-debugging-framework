export interface DiffLine {
  kind: 'same' | 'add' | 'remove';
  text: string;
  /** Line number in the old file, for lines that are in it. */
  old?: number;
  /** Line number in the new file, for lines that are in it. */
  new?: number;
}

const lines = (text: string | null): string[] => {
  if (text === null || text === '') return [];
  const parts = text.split('\n');
  if (parts.at(-1) === '') parts.pop();
  return parts;
};

/** Line diff by longest common subsequence, after trimming what is equal at both ends. */
export function diffLines(before: string | null, after: string | null): DiffLine[] {
  const a = lines(before);
  const b = lines(after);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a.at(-1 - tail) === b.at(-1 - tail)) tail++;

  const n = a.length - head - tail;
  const m = b.length - head - tail;
  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i]![j] =
        a[head + i] === b[head + j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }

  const out: DiffLine[] = [];
  const same = (i: number, j: number) => out.push({ kind: 'same', text: a[i]!, old: i + 1, new: j + 1 });
  for (let i = 0; i < head; i++) same(i, i);
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[head + i] === b[head + j]) {
      same(head + i++, head + j++);
    } else if (i < n && (j === m || table[i + 1]![j]! >= table[i]![j + 1]!)) {
      out.push({ kind: 'remove', text: a[head + i]!, old: head + ++i });
    } else {
      out.push({ kind: 'add', text: b[head + j]!, new: head + ++j });
    }
  }
  for (let k = tail; k > 0; k--) same(a.length - k, b.length - k);
  return out;
}

/** Keeps changed lines plus some context. Returns separate blocks. */
export function hunks(diff: DiffLine[], context = 3): DiffLine[][] {
  const keep = new Set<number>();
  diff.forEach((line, index) => {
    if (line.kind !== 'same') {
      for (let k = index - context; k <= index + context; k++) if (k >= 0 && k < diff.length) keep.add(k);
    }
  });
  const blocks: DiffLine[][] = [];
  let last = -2;
  for (const index of [...keep].sort((x, y) => x - y)) {
    if (index !== last + 1) blocks.push([]);
    blocks.at(-1)!.push(diff[index]!);
    last = index;
  }
  return blocks;
}

export const changedLines = (diff: DiffLine[]): number => {
  const added = diff.filter((line) => line.kind === 'add').length;
  const removed = diff.filter((line) => line.kind === 'remove').length;
  return Math.max(added, removed);
};
