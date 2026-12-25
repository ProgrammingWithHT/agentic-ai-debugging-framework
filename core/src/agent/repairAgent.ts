/**
 * Offline agent. Works without a language model, so the study can run with the
 * same behaviour for every participant and the app works without an API key.
 *
 * It is a small template-based program repair engine: run the checks, read the
 * failure, list the fixes that are known for that kind of failure, try each one on
 * a copy, and propose the one that the evidence supports best.
 */
import type { Evidence, FileEdit, FixProposal } from '../types';
import { compareReports, failing, type CheckerVerdict } from '../verification';
import { applyEdits, editSize } from '../workspace';
import { collectionsAbc, distutilsVersion, versionConflict } from './rules/imports';
import { missingColon, mixedIndentation, pythonTwo, stepInsideCondition, unclosedBracket } from './rules/syntax';
import { checkpointMismatch, linearMismatch, viewInsteadOfTranspose } from './rules/tensors';
import { isProjectCode, type Candidate, type Failure, type Rule, type RuleContext } from './rules/types';
import { sameEdits, type AgentContext, type DebuggingAgent } from './types';

const RULES: Rule[] = [
  collectionsAbc,
  distutilsVersion,
  versionConflict,
  unclosedBracket,
  missingColon,
  mixedIndentation,
  pythonTwo,
  linearMismatch,
  checkpointMismatch,
  stepInsideCondition,
  viewInsteadOfTranspose,
];

const MOST_TRIALS = 6;

interface Trial {
  candidate: Candidate;
  proposal: FixProposal;
  verdict: CheckerVerdict;
  works: boolean;
}

let counter = 0;

function toProposal(candidate: Candidate, files: Record<string, string>): FixProposal {
  const edits: FileEdit[] = Object.entries(candidate.changes)
    .map(([path, after]) => ({ path, before: files[path] ?? null, after }))
    .filter((edit) => edit.before !== edit.after);
  return {
    id: `repair-${++counter}`,
    title: candidate.title,
    diagnosis: candidate.diagnosis,
    rationale: candidate.rationale,
    edits,
    evidence: candidate.evidence,
    assumptions: candidate.assumptions ?? [],
    uncertainty: candidate.uncertainty ?? '',
    alternatives: [],
    modelAgreement: candidate.support,
  };
}

function locate(context: AgentContext): Failure[] {
  return failing(context.checks).flatMap(({ error }) => {
    if (!error) return [];
    const frame = error.frames.findLast((f) => isProjectCode(f.path)) ?? error.frames.at(-1);
    return [{ error, path: frame?.path ?? '', line: frame?.line ?? 0 }];
  });
}

export class RepairAgent implements DebuggingAgent {
  readonly id = 'repair';
  readonly name = 'Repair engine';

  async propose(context: AgentContext): Promise<FixProposal | null> {
    const { files, checks, step } = context;

    // Issue investigation
    const failures = locate(context);
    const problem = checks.syntax[0];
    step(
      'investigating',
      failures.length
        ? `Ran the checks: ${failing(checks).length} of ${checks.tests.length} fail`
        : `Ran the checks: all ${checks.tests.length} pass, so none of them shows the problem`,
    );
    const place = problem ? `${problem.path}:${problem.line}` : failures[0]?.path ? `${failures[0].path}:${failures[0].line}` : '';
    if (place) step('investigating', `Followed the error to ${place}`);
    else step('investigating', 'Read the code with the report in mind');
    context.signal.throwIfAborted();

    // Planning
    const rules: RuleContext = { files, failures, syntax: checks.syntax, issue: `${context.title}\n${context.issue}` };
    const proposals = RULES.flatMap((rule) => rule(rules))
      .map((candidate) => ({ candidate, proposal: toProposal(candidate, files) }))
      .filter(({ proposal }) => proposal.edits.length > 0)
      .filter(({ proposal }) => !context.attempts.some((attempt) => sameEdits(attempt.proposal, proposal)))
      .slice(0, MOST_TRIALS);
    if (!proposals.length) {
      step('planning', 'Found no fix to suggest');
      return null;
    }
    step('planning', proposals.length === 1 ? 'Found one possible fix' : `Found ${proposals.length} possible fixes`);

    // Fix proposal: try each on a copy, then pick
    const trials: Trial[] = [];
    for (const { candidate, proposal } of proposals) {
      context.signal.throwIfAborted();
      const report = await context.sandbox.check(applyEdits(files, proposal.edits));
      context.tool(true);
      const verdict = compareReports(checks, report);
      const works = verdict.compiles && !verdict.regressions.length && (verdict.fixedShare ?? 1) === 1;
      trials.push({ candidate, proposal, verdict, works });
    }
    trials.sort(
      (a, b) =>
        Number(b.works) - Number(a.works) ||
        b.candidate.support - a.candidate.support ||
        editSize(a.proposal.edits) - editSize(b.proposal.edits),
    );
    const best = trials[0]!;
    const rivals = trials.filter((trial) => trial.works);
    const total = rivals.reduce((sum, trial) => sum + trial.candidate.support, 0);
    const backed = best.works && best.verdict.fixedShare !== null;

    const tested: Evidence[] = backed
      ? [{ ref: 'checks', text: `All ${best.verdict.report.tests.length} pass on a copy with this fix` }]
      : [];
    step('proposing', best.proposal.title);
    return {
      ...best.proposal,
      evidence: [...best.proposal.evidence, ...tested],
      // Support for this fix as a share of all fixes that also work. With no check to
      // confirm it, the rule's own support is all there is.
      modelAgreement: backed ? best.candidate.support / total : best.candidate.support,
      alternatives: trials.slice(1).map(({ candidate, verdict, works }) => ({
        title: candidate.title,
        why: works
          ? candidate.uncertainty || 'It also passes the checks, but the evidence for it is weaker.'
          : `It does not pass: ${failing(verdict.report)[0]?.error?.message.split('\n')[0] ?? verdict.report.syntax[0]?.message ?? 'the checks still fail'}`,
      })),
    };
  }
}
