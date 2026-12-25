/**
 * When the app is published as a page on claude.ai, the page can ask Claude on the
 * viewer's own account and keep shared data. Types cover only what is used here.
 * Everywhere else `window.claude` does not exist and these functions return null.
 */
export interface Sample {
  (
    input: string,
    options?: {
      signal?: AbortSignal;
      cache?: false;
      tools?: {
        name: string;
        description: string;
        inputSchema?: object;
        execute(input: Record<string, unknown>): unknown;
      }[];
    },
  ): Promise<{ text: string; truncated: boolean }>;
}

interface Snapshot {
  id: string;
  data(): Record<string, unknown> | undefined;
}

export interface Db {
  doc(path: string): { set(data: object): Promise<void>; delete(): Promise<void> };
  collection(path: string): {
    limit(n: number): { get(): Promise<{ docs: Snapshot[]; metadata: { fromCache: boolean } }> };
  };
}

export interface Downloads {
  save(file: { filename: string; data: string | Blob }): Promise<unknown>;
}

interface User {
  can(name: string): Promise<boolean | null>;
}

interface Names {
  sample: Sample;
  db: Db;
  downloads: Downloads;
  user: User;
}

declare global {
  interface Window {
    claude?: { use?<K extends keyof Names>(name: K): Promise<Names[K] | null> };
  }
}

export const onClaudePage = (): boolean => typeof window.claude?.use === 'function';

export async function use<K extends keyof Names>(name: K): Promise<Names[K] | null> {
  try {
    return (await window.claude?.use?.(name)) ?? null;
  } catch {
    return null;
  }
}
