/**
 * Execution. Every change starts from a checkpoint and is checked afterwards. A
 * change that does not hold up is taken back out.
 */
import type { FrameworkConfig } from './config';
import type { CheckReport, FixProposal, Sandbox } from './types';
import { compareReports, isGreen } from './verification';
import { editSize, type Workspace } from './workspace';

export type ExecutionResult =
  | { status: 'applied'; report: CheckReport }
  | { status: 'rolled-back'; report: CheckReport; reason: string }
  /** State 2 only: the change is larger than controlled execution allows. */
  | { status: 'held'; reason: string };

export async function execute(
  workspace: Workspace,
  proposal: FixProposal,
  mode: 'full' | 'controlled',
  before: CheckReport,
  sandbox: Sandbox,
  limits: FrameworkConfig['controlled'],
): Promise<ExecutionResult> {
  if (mode === 'controlled') {
    const size = editSize(proposal.edits);
    if (proposal.edits.length > limits.maxFiles || size > limits.maxChangedLines) {
      return {
        status: 'held',
        reason: `It changes ${size} lines in ${proposal.edits.length} files. Controlled execution stops at ${limits.maxChangedLines} lines and ${limits.maxFiles} files.`,
      };
    }
  }

  workspace.apply(proposal.edits, 'agent');
  const report = await sandbox.check(workspace.files);
  const { regressions } = compareReports(before, report);
  if (isGreen(report)) return { status: 'applied', report };

  workspace.undo();
  const still = report.tests.filter((row) => row.status !== 'pass').length;
  return {
    status: 'rolled-back',
    report,
    reason: regressions.length
      ? `It broke a check that passed before: ${regressions.join(', ')}`
      : `${still} of ${report.tests.length} checks still fail`,
  };
}
