/** Package dependency failures: names that moved or were removed, and version conflicts. */
import { lineOf, replaceLine, type Candidate, type Rule } from './types';

const ABC = new Set(
  ('Awaitable Callable Collection Container Coroutine Generator Hashable ItemsView Iterable Iterator KeysView Mapping ' +
    'MappingView MutableMapping MutableSequence MutableSet Reversible Sequence Set Sized ValuesView').split(' '),
);

/** `from collections import Mapping` stopped working in Python 3.10. */
export const collectionsAbc: Rule = ({ files, failures }) => {
  const failure = failures.find(({ error }) => /cannot import name '\w+' from 'collections'/.test(error.message));
  if (!failure) return [];
  const text = files[failure.path] ?? '';
  const statement = lineOf(text, failure.line);
  const names = /^from collections import \(?([^)]+)\)?$/.exec(statement)?.[1]?.split(',').map((n) => n.trim()).filter(Boolean);
  if (!names) return [];
  const moved = names.filter((name) => ABC.has(name.split(' ')[0]!));
  const kept = names.filter((name) => !moved.includes(name));
  if (!moved.length) return [];
  const lines = [
    ...(kept.length ? [`from collections import ${kept.join(', ')}`] : []),
    `from collections.abc import ${moved.join(', ')}`,
  ];
  return [
    {
      title: `Import ${moved.join(', ')} from collections.abc`,
      diagnosis: `${moved.join(', ')} moved from collections to collections.abc, and Python 3.10 removed the old name. The import on line ${failure.line} fails before any other code runs.`,
      rationale: kept.length
        ? `Only ${moved.join(', ')} moved. ${kept.join(', ')} stays where it was, so the import is split in two.`
        : 'The names are the same in the new place, so nothing else has to change.',
      changes: { [failure.path]: replaceLine(text, failure.line, () => lines.join('\n')) },
      evidence: [{ ref: `${failure.path}:${failure.line}`, text: statement }],
      support: 0.95,
    },
  ];
};

/** distutils left the standard library in Python 3.12. */
export const distutilsVersion: Rule = ({ files, failures }) => {
  const failure = failures.find(({ error }) => /No module named 'distutils/.test(error.message));
  if (!failure) return [];
  const text = files[failure.path] ?? '';
  const statement = lineOf(text, failure.line);
  const name = /^from distutils\.version import (LooseVersion|StrictVersion)$/.exec(statement)?.[1];
  if (!name) return [];
  const has = 'site-packages/packaging/version.py' in files;
  const out: Candidate[] = [];
  if (has) {
    out.push({
      title: 'Compare versions with packaging.version',
      diagnosis: `distutils was removed in Python 3.12, so the import on line ${failure.line} fails.`,
      rationale: `packaging is already installed and its Version class sorts by value, so 1.10 comes after 1.9. The rest of the file keeps using the name ${name}.`,
      changes: {
        [failure.path]: replaceLine(text, failure.line, () => `from packaging.version import Version as ${name}`),
      },
      evidence: [
        { ref: `${failure.path}:${failure.line}`, text: statement },
        { ref: 'site-packages/packaging/version.py', text: 'class Version' },
      ],
      assumptions: ['Every version string in use is a normal version number'],
      support: 0.9,
    });
  }
  out.push({
    title: 'Compare versions as tuples of numbers',
    diagnosis: `distutils was removed in Python 3.12, so the import on line ${failure.line} fails.`,
    rationale: 'A small helper turns "1.10.0" into (1, 10, 0). It needs no package, but it ignores endings such as rc1.',
    changes: {
      [failure.path]: replaceLine(
        text,
        failure.line,
        () => `import re\n\n\ndef ${name}(text):\n    """'1.10.0' becomes (1, 10, 0)."""\n    return tuple(int(part) for part in re.findall(r"\\d+", text))`,
      ),
    },
    evidence: [{ ref: `${failure.path}:${failure.line}`, text: statement }],
    uncertainty: 'It treats a release candidate as newer than the release itself.',
    support: has ? 0.15 : 0.6,
  });
  return out;
};

type Index = Record<string, Record<string, string[]>>;
const asTuple = (version: string) => version.split('.').map(Number);
const compare = (a: string, b: string): number => {
  const [x, y] = [asTuple(a), asTuple(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};
const allows = (rule: string, version: string): boolean =>
  rule.split(',').every((part) => {
    const [, op, bound] = /^\s*(>=|<=|==|>|<)\s*([\d.]+)\s*$/.exec(part) ?? [];
    if (!op || !bound) return true;
    const order = compare(version, bound);
    return { '>=': order >= 0, '<=': order <= 0, '==': order === 0, '>': order > 0, '<': order < 0 }[op]!;
  });

/** Two packages want different versions of a third one. */
export const versionConflict: Rule = ({ files, failures }) => {
  const message = failures.map(({ error }) => error.message).find((m) => /requirements\.txt pins/.test(m));
  const [, name, version, other, rule, pinned] =
    /(\w+) ([\d.]+) needs (\w+?)([<>=][^ ]*), but requirements\.txt pins \w+==([\d.]+)/.exec(message ?? '') ?? [];
  const indexPath = Object.keys(files).find((path) => path.endsWith('index.json'));
  const requirements = files['requirements.txt'];
  if (!name || !version || !other || !rule || !pinned || !indexPath || !requirements) return [];

  const index = JSON.parse(files[indexPath]!) as Index;
  const pins = Object.fromEntries(
    requirements.split('\n').map((line) => line.trim().split('==')).filter((pair) => pair.length === 2),
  ) as Record<string, string>;
  const rules = Object.entries(pins).flatMap(([pack, v]) =>
    (index[pack]?.[v] ?? []).flatMap((need) => {
      const [, target, range] = /^(\w+?)([<>=].*)$/.exec(need) ?? [];
      return target === other && range ? [{ pack, version: v, range }] : [];
    }),
  );
  const fits = Object.keys(index[other] ?? {}).filter((v) => rules.every(({ range }) => allows(range, v))).sort(compare).reverse();
  const older = Object.entries(index[name] ?? {})
    .filter(([v, needs]) => compare(v, version) < 0 && needs.every((n) => !n.startsWith(other) || allows(n.slice(other.length), pinned)))
    .map(([v]) => v);
  const line = requirements.split('\n').findIndex((l) => l.trim() === `${other}==${pinned}`) + 1;
  const pin = (pack: string, from: string, to: string) => requirements.replace(`${pack}==${from}`, `${pack}==${to}`);
  const evidence = [
    { ref: `requirements.txt:${line}`, text: `${other}==${pinned}` },
    ...rules.map(({ pack, version: v, range }) => ({ ref: indexPath, text: `${pack} ${v} needs ${other}${range}` })),
  ];

  return [
    ...fits.slice(0, 2).map((to, rank): Candidate => ({
      title: `Pin ${other} to ${to}`,
      diagnosis: `${name} ${version} needs ${other}${rule}, but requirements.txt pins ${other} to ${pinned}.`,
      rationale: `${other} ${to} is ${rank ? 'also inside' : 'the newest version inside'} the range that ${rules.map((r) => r.pack).join(' and ')} accept, so only one pin changes.`,
      changes: { 'requirements.txt': pin(other, pinned, to) },
      evidence,
      assumptions: [`No other code depends on ${other} ${pinned}`],
      uncertainty: rank
        ? 'It fits as well, but it is an older version.'
        : `The checks show that the versions fit together. They do not run ${other} itself.`,
      support: rank ? 0.2 : 0.7,
    })),
    ...older.map((to): Candidate => ({
      title: `Go back to ${name} ${to}`,
      diagnosis: `${name} ${version} needs ${other}${rule}, but requirements.txt pins ${other} to ${pinned}.`,
      rationale: `${name} ${to} still works with ${other} ${pinned}.`,
      changes: { 'requirements.txt': pin(name, version, to) },
      evidence,
      uncertainty: `It undoes the ${name} upgrade.`,
      support: 0.1,
    })),
  ];
};
