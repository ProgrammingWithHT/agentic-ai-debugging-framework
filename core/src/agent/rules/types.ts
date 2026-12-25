import type { Evidence, FileMap, PyError, SyntaxProblem } from '../../types';

export interface Failure {
  error: PyError;
  /** The deepest frame in the project itself, not in its checks or packages. */
  path: string;
  line: number;
}

export interface RuleContext {
  files: FileMap;
  failures: Failure[];
  syntax: SyntaxProblem[];
  issue: string;
}

export interface Candidate {
  title: string;
  diagnosis: string;
  rationale: string;
  /** New content per file. `null` deletes the file. */
  changes: Record<string, string | null>;
  evidence: Evidence[];
  assumptions?: string[];
  uncertainty?: string;
  /** 0 to 1: how strongly the evidence points to this fix. */
  support: number;
}

export type Rule = (context: RuleContext) => Candidate[];

export const lineOf = (text: string, line: number): string => text.split('\n')[line - 1]?.trim() ?? '';

export function replaceLine(text: string, line: number, change: (old: string) => string): string {
  const lines = text.split('\n');
  lines[line - 1] = change(lines[line - 1] ?? '');
  return lines.join('\n');
}

export const isProjectCode = (path: string): boolean =>
  path.endsWith('.py') && !/(^|\/)(tests?|site-packages)\//.test(path);
