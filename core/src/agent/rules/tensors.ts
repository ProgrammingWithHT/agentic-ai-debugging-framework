/** Deep-learning shape errors, loud ones and silent ones. */
import { isProjectCode, lineOf, replaceLine, type Candidate, type Rule } from './types';

type Constants = Record<string, number>;

/** `HIDDEN = 64` anywhere in the project becomes { HIDDEN: 64, 'config.HIDDEN': 64 }. */
function constants(files: Record<string, string>): Constants {
  const out: Constants = {};
  for (const [path, text] of Object.entries(files)) {
    if (!isProjectCode(path)) continue;
    const module = path.replace(/\.py$/, '').split('/').at(-1)!;
    for (const [, name, value] of text.matchAll(/^([A-Z][A-Z0-9_]*)\s*=\s*(\d+)\s*$/gm)) {
      out[name!] = Number(value);
      out[`${module}.${name}`] = Number(value);
    }
  }
  return out;
}

/** Evaluates `64`, `config.HIDDEN` and `8 * 4 * 4`. Anything else is NaN. */
const evaluate = (expression: string, known: Constants): number =>
  expression.split('*').reduce((product, factor) => {
    const text = factor.trim();
    return product * (/^\d+$/.test(text) ? Number(text) : (known[text] ?? NaN));
  }, 1);

interface Layer {
  path: string;
  line: number;
  name: string;
  input: string;
  output: string;
}

const layers = (files: Record<string, string>): Layer[] =>
  Object.entries(files)
    .filter(([path]) => isProjectCode(path))
    .flatMap(([path, text]) =>
      text.split('\n').flatMap((line, index) => {
        const match = /self\.(\w+)\s*=\s*(?:\w+\.)*Linear\(\s*([^,]+?)\s*,\s*([^,)]+?)\s*[,)]/.exec(line);
        return match ? [{ path, line: index + 1, name: match[1]!, input: match[2]!, output: match[3]! }] : [];
      }),
    );

/** mat1 and mat2 shapes cannot be multiplied (4x64 and 128x10) */
export const linearMismatch: Rule = ({ files, failures }) => {
  const shapes = failures
    .map(({ error }) => /cannot be multiplied \(\d+x(\d+) and (\d+)x\d+\)/.exec(error.message))
    .find(Boolean);
  if (!shapes) return [];
  const [arrives, expected] = [Number(shapes[1]), Number(shapes[2])];
  const known = constants(files);
  const all = layers(files);

  return all.flatMap((layer): Candidate[] => {
    if (evaluate(layer.input, known) !== expected) return [];
    const text = files[layer.path]!;
    const source = all.find((l) => l !== layer && l.path === layer.path && evaluate(l.output, known) === arrives);
    const named = source && /[A-Za-z]/.test(source.output) ? source.output : undefined;

    // `8 * 4 * 4` becomes `8 * 3 * 3` when the square root works out.
    const factors = /^(\d+) \* (\d+) \* \2$/.exec(layer.input);
    const side = factors ? Math.sqrt(arrives / Number(factors[1])) : NaN;
    const replacement = named ?? (Number.isInteger(side) ? `${factors![1]} * ${side} * ${side}` : String(arrives));

    const out: Candidate[] = [
      {
        title: `Give ${layer.name} ${arrives} inputs`,
        diagnosis: `${layer.name} expects ${expected} features, but ${source ? source.name : 'the layer before it'} sends ${arrives}.`,
        rationale: named
          ? `${named} is ${arrives} in the project's own configuration, and ${source!.name} already uses it. Using the same name keeps the two layers in step.`
          : `${arrives} is what really arrives there, so only the size of ${layer.name} changes.`,
        changes: { [layer.path]: replaceLine(text, layer.line, (old) => old.replace(`Linear(${layer.input}`, `Linear(${replacement}`)) },
        evidence: [
          { ref: `${layer.path}:${layer.line}`, text: lineOf(text, layer.line) },
          ...(source ? [{ ref: `${source.path}:${source.line}`, text: lineOf(text, source.line) }] : []),
        ],
        assumptions: [`Saved weights for ${layer.name} are not needed: its size changes`],
        support: named ? 0.85 : 0.8,
      },
    ];
    if (source) {
      out.push({
        title: `Give ${source.name} ${expected} outputs`,
        diagnosis: `${layer.name} expects ${expected} features, but ${source.name} sends ${arrives}.`,
        rationale: `Then ${source.name} sends what ${layer.name} expects.`,
        changes: {
          [source.path]: replaceLine(text, source.line, (old) =>
            old.replace(new RegExp(`(Linear\\(\\s*[^,]+,\\s*)${source.output.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), `$1${expected}`),
          ),
        },
        evidence: [{ ref: `${source.path}:${source.line}`, text: lineOf(text, source.line) }],
        uncertainty: named ? `It goes against ${named} = ${arrives} in the configuration.` : '',
        support: named ? 0.15 : 0.35,
      });
    }
    return out;
  });
};

/** size mismatch for head.weight: copying a param with shape ... from checkpoint */
export const checkpointMismatch: Rule = ({ files, failures }) => {
  const failure = failures.find(({ error }) => /size mismatch for [\w.]+: copying a param/.test(error.message));
  if (!failure) return [];
  const changed = [...new Set([...failure.error.message.matchAll(/size mismatch for (\w+)/g)].map((m) => m[1]!))];
  const saved = Object.keys(files).find((path) => /(^|\/)checkpoints?\//.test(path));
  const text = files[failure.path] ?? '';
  const call = /^(\s*)(\w+)\.load_state_dict\((.+)\)\s*$/.exec(text.split('\n')[failure.line - 1] ?? '');
  const evidence = [
    { ref: `${failure.path}:${failure.line}`, text: lineOf(text, failure.line) },
    ...(saved ? [{ ref: saved, text: `Saved with the old size of ${changed.join(', ')}` }] : []),
  ];
  const diagnosis = `The checkpoint was saved before ${changed.join(', ')} changed size, so its weights no longer fit the model.`;
  const out: Candidate[] = [];
  if (saved) {
    out.push({
      title: `Delete the old checkpoint ${saved}`,
      diagnosis,
      rationale: 'Without the old file, training starts straight away with the new layer size. It is the smallest change that makes the checks pass.',
      changes: { [saved]: null },
      evidence,
      assumptions: ['The training that is saved in this file is no longer needed'],
      uncertainty: 'Training would begin again from epoch 0.',
      support: 0.55,
    });
  }
  if (call) {
    const [, space, model, weights] = call;
    const library = 'site-packages/torchlite/__init__.py' in files ? 'torchlite' : 'torch';
    const fits = [
      `${space}own = ${model}.state_dict()`,
      `${space}fits = {`,
      `${space}    name: values`,
      `${space}    for name, values in ${weights}.items()`,
      `${space}    if name in own and tensor(values).shape == tensor(own[name]).shape`,
      `${space}}`,
      `${space}${model}.load_state_dict(fits, strict=False)`,
    ].join('\n');
    const lines = replaceLine(text, failure.line, () => fits).split('\n');
    const lastImport = lines.findLastIndex((line) => /^(import|from)\s/.test(line));
    lines.splice(lastImport, 0, `from ${library} import tensor`);
    out.push({
      title: `Load every layer that still fits, and start ${changed.join(', ')} fresh`,
      diagnosis,
      rationale: `The other layers keep their training and the epoch count goes on. Only ${changed.join(', ')} has to learn again.`,
      changes: { [failure.path]: lines.join('\n') },
      evidence,
      uncertainty: `${changed.join(', ')} starts untrained, so the first results will be worse than before.`,
      support: 0.45,
    });
  }
  return out;
};

/**
 * `.view(batch, heads, time, ...)` on a (batch, time, width) tensor has the right
 * shape but mixes time steps. It needs `.view(batch, time, heads, ...)` and then a
 * transpose. Nothing crashes, so this is offered only from the report and the code.
 */
export const viewInsteadOfTranspose: Rule = ({ files, syntax, failures }) => {
  if (syntax.length || failures.length) return [];
  return Object.entries(files)
    .filter(([path]) => isProjectCode(path))
    .flatMap(([path, text]): Candidate[] =>
      text.split('\n').flatMap((line, index, lines): Candidate[] => {
        const view = /\.(?:view|reshape)\((\w+), (\w+), (\w+), ([^)]+(?:\([^)]*\))?[^)]*)\)/.exec(line);
        if (!view || /transpose|permute/.test(line)) return [];
        const [whole, batch, first, second, rest] = view;
        const unpack = lines.slice(0, index).findLast((l) => /=\s*\w+\.(shape|size\(\))/.test(l)) ?? '';
        const order = unpack.split('=')[0]!.split(',').map((n) => n.trim());
        // The tensor arrives as (batch, second, ...), but the view puts `first` in front of it.
        if (order[0] !== batch || order[1] !== second || order.includes(first!)) return [];
        return [
          {
            title: `Split ${first} with a transpose, not with view alone`,
            diagnosis: `Line ${index + 1} reads the numbers in the wrong order. The shape is right, so nothing fails, but each of the ${first} gets values from different ${second} steps.`,
            rationale: `The tensor is laid out as (${order.join(', ')}). Splitting the last part first and then swapping two dimensions keeps every ${second} step together.`,
            changes: {
              [path]: replaceLine(text, index + 1, (old) =>
                old.replace(whole!, `.view(${batch}, ${second}, ${first}, ${rest}).transpose(1, 2)`),
              ),
            },
            evidence: [
              { ref: `${path}:${lines.indexOf(unpack) + 1}`, text: unpack.trim() },
              { ref: `${path}:${index + 1}`, text: line.trim() },
            ],
            uncertainty: 'The checks look only at shapes, not at the values.',
            support: 0.65,
          },
        ];
      }),
    );
};
