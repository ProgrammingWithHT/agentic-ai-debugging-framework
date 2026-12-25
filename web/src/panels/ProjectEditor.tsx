import type { FileMap } from '@aadf/core';
import { Plus, Trash2 } from 'lucide-react';

export interface OwnProject {
  title: string;
  issue: string;
  /** A list, not a map, so that a half-typed file name does not swallow another file. */
  files: { path: string; text: string }[];
}

export const EXAMPLE: OwnProject = {
  title: 'The average of an empty list crashes',
  issue: 'average([]) should return 0.0 so that the report can be printed for a day without sales. Right now it crashes.',
  files: [
    { path: 'stats.py', text: 'def average(values):\n    """Mean of the values. An empty list gives 0.0."""\n    return sum(values) / len(values)\n' },
    {
      path: 'tests/test_stats.py',
      text: 'import unittest\n\nfrom stats import average\n\n\nclass AverageTest(unittest.TestCase):\n    def test_numbers(self):\n        self.assertEqual(average([1, 2, 3]), 2.0)\n\n    def test_empty_list(self):\n        self.assertEqual(average([]), 0.0)\n',
    },
  ],
};

export const ownFiles = (project: OwnProject): FileMap => {
  const files: FileMap = {};
  for (const { path, text } of project.files) {
    const clean = path.trim().replace(/^\.?\//, '');
    if (clean) files[clean] = text;
  }
  if (Object.keys(files).some((path) => path.startsWith('tests/')) && !files['tests/__init__.py']) files['tests/__init__.py'] = '';
  return files;
};

/** What stops this project from running, or null. */
export function ownProblem(project: OwnProject): string | null {
  const paths = project.files.map((file) => file.path.trim());
  if (!project.issue.trim()) return 'Describe the bug first.';
  if (!paths.some(Boolean)) return 'Add at least one file.';
  const twice = paths.find((path, index) => path && paths.indexOf(path) !== index);
  if (twice) return `Two files are called ${twice}.`;
  const bad = paths.find((path) => path.split('/').includes('..'));
  return bad ? `${bad} is outside the project.` : null;
}

export function ProjectEditor({ project, onChange }: { project: OwnProject; onChange(project: OwnProject): void }) {
  const file = (index: number, change: Partial<OwnProject['files'][number]>) =>
    onChange({ ...project, files: project.files.map((item, i) => (i === index ? { ...item, ...change } : item)) });
  return (
    <section className="workspace own" aria-label="Your own code">
      <h2>Your own code</h2>
      <p className="hint">
        Plain Python without extra packages. Put unittest checks in files such as <code>tests/test_name.py</code>. Everything runs in your browser.
      </p>
      <div className="field">
        <label htmlFor="own-title">Bug</label>
        <input id="own-title" value={project.title} onChange={(event) => onChange({ ...project, title: event.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="own-issue">What goes wrong, and what should happen?</label>
        <textarea id="own-issue" rows={3} value={project.issue} onChange={(event) => onChange({ ...project, issue: event.target.value })} />
      </div>
      {project.files.map((item, index) => (
        <fieldset key={index} className="own-file">
          <legend className="sr-only">File {index + 1}</legend>
          <div className="row">
            <input aria-label={`Path of file ${index + 1}`} placeholder="folder/name.py" className="code" value={item.path} onChange={(event) => file(index, { path: event.target.value })} />
            <button type="button" className="button is-small" onClick={() => onChange({ ...project, files: project.files.filter((_, i) => i !== index) })}>
              <Trash2 aria-hidden /> Remove
            </button>
          </div>
          <textarea
            aria-label={`Content of file ${index + 1}`}
            className="code"
            rows={Math.min(18, Math.max(5, item.text.split('\n').length + 1))}
            spellCheck={false}
            value={item.text}
            onChange={(event) => file(index, { text: event.target.value })}
          />
        </fieldset>
      ))}
      <button type="button" className="button is-small" onClick={() => onChange({ ...project, files: [...project.files, { path: '', text: '' }] })}>
        <Plus aria-hidden /> Add file
      </button>
    </section>
  );
}
