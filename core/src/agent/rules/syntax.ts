/** Syntax anomalies: code that does not compile, and indentation that compiles but does the wrong thing. */
import { isProjectCode, lineOf, replaceLine, type Candidate, type Rule } from './types';

const indentOf = (line: string): number => line.length - line.trimStart().length;

export const unclosedBracket: Rule = ({ files, syntax }) =>
  syntax.flatMap((problem): Candidate[] => {
    const open = /^'([([{])' was never closed$/.exec(problem.message)?.[1];
    if (!open) return [];
    const close = { '(': ')', '[': ']', '{': '}' }[open]!;
    const lines = files[problem.path]!.split('\n');
    const base = indentOf(lines[problem.line - 1]!);
    // The statement goes on for as long as the lines are indented deeper than its first one.
    let end = problem.line - 1;
    while (end + 1 < lines.length && lines[end + 1]!.trim() && indentOf(lines[end + 1]!) > base) end++;
    return [...new Set([end, problem.line - 1])].map((index, rank) => ({
      title: `Close the ${open === '(' ? 'parenthesis' : open === '[' ? 'square bracket' : 'curly bracket'} on line ${index + 1}`,
      diagnosis: `The "${open}" on line ${problem.line} is never closed, so Python cannot read the file at all.`,
      rationale: rank
        ? 'The bracket could also close on the line where it opens.'
        : `The statement ends on line ${index + 1}: the next line is empty or no longer indented.`,
      changes: { [problem.path]: replaceLine(files[problem.path]!, index + 1, (old) => `${old.trimEnd()}${close}`) },
      evidence: [
        { ref: `${problem.path}:${problem.line}`, text: lineOf(files[problem.path]!, problem.line) },
        { ref: `${problem.path}:${index + 1}`, text: lineOf(files[problem.path]!, index + 1) },
      ],
      support: rank ? 0.2 : 0.9,
    }));
  });

export const missingColon: Rule = ({ files, syntax }) =>
  syntax
    .filter((problem) => problem.message === "expected ':'")
    .map((problem) => ({
      title: `Add the missing colon on line ${problem.line}`,
      diagnosis: `Line ${problem.line} starts a block but does not end with a colon.`,
      rationale: 'Adding the colon is the only change the line needs.',
      changes: {
        [problem.path]: replaceLine(files[problem.path]!, problem.line, (old) => old.replace(/(\s*(?:#.*)?)$/, ':$1')),
      },
      evidence: [{ ref: `${problem.path}:${problem.line}`, text: lineOf(files[problem.path]!, problem.line) }],
      support: 0.9,
    }));

export const mixedIndentation: Rule = ({ files, syntax }) =>
  syntax
    .filter((problem) => problem.type === 'TabError' || (problem.type === 'IndentationError' && files[problem.path]!.includes('\t')))
    .map((problem) => ({
      title: 'Use spaces for all indentation',
      diagnosis: `The file mixes tabs and spaces, so Python cannot tell which block line ${problem.line} belongs to.`,
      rationale: 'Every tab becomes four spaces, which is what the rest of the file uses.',
      changes: {
        [problem.path]: files[problem.path]!.replace(/^[ \t]+/gm, (space) => space.replace(/\t/g, '    ')),
      },
      evidence: [{ ref: `${problem.path}:${problem.line}`, text: lineOf(files[problem.path]!, problem.line) }],
      uncertainty: 'It assumes that a tab stands for four spaces.',
      support: 0.8,
    }));

/** `print "x"` and `except Error, name:` come from Python 2. */
export const pythonTwo: Rule = ({ files, syntax }) =>
  syntax
    .filter((problem) => /Missing parentheses in call to 'print'|multiple exception types/.test(problem.message))
    .map((problem) => {
      const before = files[problem.path]!;
      const notes: string[] = [];
      const after = before
        .split('\n')
        .map((line, index) => {
          const print = /^(\s*)print\s+(?!\()(.+?)\s*$/.exec(line);
          if (print) {
            notes.push(`line ${index + 1}: print is a function now`);
            return `${print[1]}print(${print[2]})`;
          }
          const except = /^(\s*except\s+[\w.]+)\s*,\s*([a-z_]\w*)\s*:/.exec(line);
          if (except) {
            notes.push(`line ${index + 1}: the exception needs "as"`);
            return line.replace(/\s*,\s*([a-z_]\w*)\s*:/, ' as $1:');
          }
          const raise = /^(\s*raise\s+[\w.]+)\s*,\s*(.+?)\s*$/.exec(line);
          if (raise) {
            notes.push(`line ${index + 1}: the message goes inside the exception`);
            return `${raise[1]}(${raise[2]})`;
          }
          return line;
        })
        .join('\n');
      return {
        title: `Bring ${problem.path} to Python 3`,
        diagnosis: `The file still has Python 2 syntax, so Python 3 stops at line ${problem.line}.`,
        rationale: `Every Python 2 form in the file is changed, not only the first one that Python reports (${notes.join('; ')}).`,
        changes: { [problem.path]: after },
        evidence: [{ ref: `${problem.path}:${problem.line}`, text: lineOf(before, problem.line) }],
        support: 0.9,
      };
    });

/**
 * Compiles, but the last step of a loop sits inside an `if`, so early rounds are
 * skipped. Only offered when the report talks about missing results.
 */
export const stepInsideCondition: Rule = ({ files, syntax, failures, issue }) => {
  if (syntax.length || failures.length || !/missing|gone|late|first|skip|start/i.test(issue)) return [];
  return Object.entries(files)
    .filter(([path]) => isProjectCode(path))
    .flatMap(([path, text]): Candidate[] => {
      const lines = text.split('\n');
      return lines.flatMap((line, index): Candidate[] => {
        const collect = /^(\s+)(\w+)\.append\(/.exec(line);
        if (!collect) return [];
        const indent = collect[1]!.length;
        const next = lines.slice(index + 1).find((l) => l.trim());
        let head = index - 1;
        while (head >= 0 && (!lines[head]!.trim() || indentOf(lines[head]!) >= indent)) head--;
        const condition = lines[head] ?? '';
        const inLoop = lines.slice(0, head).findLast((l) => l.trim() && indentOf(l) < indentOf(condition));
        if (!/^\s*if\b/.test(condition) || !/^\s*for\b/.test(inLoop ?? '') || !/^\s*return\b/.test(next ?? '')) return [];
        return [
          {
            title: `Move line ${index + 1} out of the if block`,
            diagnosis: `${collect[2]}.append runs only when "${condition.trim().replace(/^if |:$/g, '')}" is true. The first rounds of the loop never add a result, which fits the missing points at the start.`,
            rationale: 'One level less indentation makes the line run in every round. Nothing else changes.',
            changes: { [path]: replaceLine(text, index + 1, (old) => ' '.repeat(indentOf(condition)) + old.trimStart()) },
            evidence: [
              { ref: `${path}:${head + 1}`, text: condition.trim() },
              { ref: `${path}:${index + 1}`, text: line.trim() },
            ],
            assumptions: ['Early positions should use the values that exist so far'],
            support: 0.6,
          },
        ];
      });
    });
};
