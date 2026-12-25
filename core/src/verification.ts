/**
 * Checkers. A proposal is tried on a copy of the workspace before anything
 * reaches the user's files. The result feeds Ma (does the checker agree with the
 * model?) and L (how easily could this go wrong?).
 */
import type { CheckReport, FileEdit, FileMap, Sandbox, TestRow } from './types';
import { applyEdits } from './workspace';

export interface CheckerVerdict {
  report: CheckReport;
  compiles: boolean;
  /** Share of the failing checks that now pass. `null` when nothing was failing. */
  fixedShare: number | null;
  /** Names of checks that passed before and do not pass now. */
  regressions: string[];
}

export const failing = (report: CheckReport): TestRow[] => report.tests.filter((row) => row.status !== 'pass');
export const passing = (report: CheckReport): TestRow[] => report.tests.filter((row) => row.status === 'pass');
/** "2 of 3 checks pass", "0 of 1 check passes" */
export const passCount = (passed: number, total: number, word = 'check'): string =>
  `${passed} of ${total} ${word}${total === 1 ? ' passes' : 's pass'}`;
export const isGreen = (report: CheckReport): boolean => !failing(report).length && !report.syntax.length;

/** One line per distinct failure, so that two reports can be compared. */
export const signature = (report: CheckReport): string =>
  [...new Set(failing(report).map((row) => `${row.error?.type}: ${row.error?.message.split('\n')[0]}`))].sort().join(' | ');

export function compareReports(before: CheckReport, after: CheckReport): CheckerVerdict {
  const now = new Map(after.tests.map((row) => [row.id, row]));
  const inModule = (module: string) => after.tests.filter((row) => row.module === module);

  const fixed = failing(before).map((row) => {
    // When a check file could not even load, all checks in it stand for that one failure.
    if (row.id.endsWith(':load')) {
      const rows = inModule(row.module);
      return rows.length ? rows.filter((r) => r.status === 'pass').length / rows.length : 0;
    }
    return now.get(row.id)?.status === 'pass' ? 1 : 0;
  });

  const regressions = passing(before)
    .filter((row) => now.get(row.id)?.status !== 'pass')
    .map((row) => row.name);
  const known = new Set(before.syntax.map((problem) => `${problem.path}:${problem.message}`));

  return {
    report: after,
    compiles: !after.syntax.some((problem) => !known.has(`${problem.path}:${problem.message}`)),
    fixedShare: fixed.length ? fixed.reduce<number>((sum, share) => sum + share, 0) / fixed.length : null,
    regressions,
  };
}

export async function tryOnCopy(
  sandbox: Sandbox,
  files: FileMap,
  edits: FileEdit[],
  before: CheckReport,
): Promise<CheckerVerdict> {
  return compareReports(before, await sandbox.check(applyEdits(files, edits)));
}
