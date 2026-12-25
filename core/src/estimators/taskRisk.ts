/**
 * Task Risk Estimator (R)
 *
 *   R = L × I
 *
 * L  Likelihood   how easily this change could go wrong
 * I  Impact       how much it would hurt if it did
 *
 * R looks at what the change does, not at how sure the agent is. Some changes
 * are high risk whatever the numbers say; those are the hard rules below.
 */
import type { FrameworkConfig } from '../config';
import type { FileEdit, FileMap } from '../types';
import { diffLines } from '../util/diff';
import { clamp01 } from '../util/math';
import type { CheckerVerdict } from '../verification';
import { editSize } from '../workspace';

export interface RiskEstimate {
  value: number;
  likelihood: number;
  impact: number;
  level: 'low' | 'high';
  /** What pushed L and I up, in plain words. */
  reasons: string[];
  /** Hard rules this change hit. Any one of them makes the risk high. */
  hardRules: string[];
}

const DESTRUCTIVE: [RegExp, string][] = [
  [/\b(?:shutil\.rmtree|os\.(?:remove|unlink|rmdir|removedirs)|\.unlink\(|\.rmdir\()/, 'It adds code that deletes files'],
  [/\b(?:os\.system|subprocess\.|os\.exec|os\.popen)/, 'It adds code that runs system commands'],
  [/\b(?:DROP\s+TABLE|TRUNCATE\s+TABLE|DELETE\s+FROM\s+\w+\s*(?:;|"|'|$))/i, 'It adds code that deletes database records'],
  [/(?<![\w.])(?:eval|exec)\(/, 'It adds code that runs text as a program'],
];

const IMPACT: [RegExp, number, string][] = [
  [/(^|\/)(checkpoints?|data|backups?|uploads|migrations?)\//i, 1, 'stored data that may have no other copy'],
  [/(^|\/)(\.env|secrets?|credentials?|auth|payments?|billing)/i, 0.95, 'security or payment code'],
  [/(^|\/)(requirements[^/]*\.txt|pyproject\.toml|setup\.(py|cfg)|package(-lock)?\.json|Pipfile|poetry\.lock)$/, 0.85, 'the package versions of the whole project'],
  [/(^|\/)(Dockerfile|docker-compose[^/]*|\.github\/|deploy|ci)/i, 0.85, 'build or deployment files'],
  [/(^|\/)site-packages\//, 0.9, 'an installed third-party package'],
  [/(^|\/)(settings|config)[^/]*\.\w+$/i, 0.6, 'shared settings'],
  [/(^|\/)(tests?|docs?)\/|\.md$/i, 0.2, 'tests or documentation'],
];

const MANIFEST = IMPACT[2]![0];
const DATA = IMPACT[0]![0];

/** How many other modules import this file. */
function importers(path: string, files: FileMap): number {
  if (!path.endsWith('.py')) return 0;
  const dotted = path.replace(/\.py$/, '').replace(/\//g, '.');
  const folder = dotted.split('.').slice(0, -1).join('.');
  const name = dotted.split('.').at(-1)!;
  const direct = new RegExp(`^\\s*(?:from|import)\\s+${dotted.replace(/\./g, '\\.')}\\b`, 'm');
  const viaFolder = new RegExp(`^\\s*from\\s+${folder.replace(/\./g, '\\.')}\\s+import\\s+[^\\n]*\\b${name}\\b`, 'm');
  return Object.entries(files).filter(
    ([other, text]) =>
      other !== path &&
      other.endsWith('.py') &&
      !/(^|\/)(tests?|site-packages)\//.test(other) &&
      (direct.test(text) || (folder !== '' && viaFolder.test(text))),
  ).length;
}

export function estimateRisk(
  input: { edits: FileEdit[]; files: FileMap; verdict: CheckerVerdict },
  config: FrameworkConfig['risk'],
): RiskEstimate {
  const { edits, files, verdict } = input;
  const reasons: string[] = [];
  const hardRules: string[] = [];

  for (const edit of edits) {
    if (edit.after === null) {
      hardRules.push(`It deletes ${edit.path}${DATA.test(edit.path) ? ', which may be the only copy' : ''}`);
    }
    const added = diffLines(edit.before, edit.after)
      .filter((line) => line.kind === 'add')
      .map((line) => line.text)
      .join('\n');
    for (const [pattern, label] of DESTRUCTIVE) if (pattern.test(added)) hardRules.push(`${label} (${edit.path})`);
    if (/(^|\/)tests?\//.test(edit.path) && edit.before !== null) {
      hardRules.push(`It changes the checks themselves (${edit.path})`);
    }
  }

  // Likelihood
  const size = editSize(edits);
  let likelihood = 0.1 + 0.2 * Math.min(1, size / 40) + 0.15 * Math.min(1, (edits.length - 1) / 3);
  if (size > 20) reasons.push(`It changes ${size} lines`);
  if (edits.length > 1) reasons.push(`It touches ${edits.length} files`);
  if (verdict.regressions.length) {
    likelihood += 0.35;
    reasons.push('A check that passed before now fails');
  }
  if (verdict.fixedShare === null) {
    likelihood += 0.25;
    reasons.push('No check can confirm that it works');
  }
  if (edits.some((edit) => MANIFEST.test(edit.path))) {
    likelihood += 0.3;
    reasons.push('It changes package versions, which can break other code');
  }
  if (hardRules.length) likelihood += 0.3;

  // Impact: the most sensitive thing it touches
  let impact = 0;
  let touches = '';
  for (const edit of edits) {
    const known = IMPACT.find(([pattern]) => pattern.test(edit.path));
    const users = importers(edit.path, files);
    let value = known?.[1] ?? (users >= 2 ? 0.55 : 0.4);
    let what = known?.[2] ?? (users >= 2 ? `a module that ${users} others import` : 'one module');
    if (edit.after === null && value < 0.8) [value, what] = [0.8, 'a file that would be gone'];
    if (value > impact) [impact, touches] = [value, what];
  }
  reasons.push(`It affects ${touches || 'nothing'}`);

  const l = clamp01(likelihood);
  const value = clamp01(l * impact);
  return {
    value,
    likelihood: l,
    impact,
    level: hardRules.length || value >= config.threshold ? 'high' : 'low',
    reasons,
    hardRules: [...new Set(hardRules)],
  };
}
