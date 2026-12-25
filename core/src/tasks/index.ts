/** Loads the task projects from core/tasks. Each one is an ordinary Python project on disk. */
import type { Category, DebugTask, FileMap, SeededFault } from '../types';

const raw = import.meta.glob<string>('../../tasks/**/*', { query: '?raw', import: 'default', eager: true });

interface TaskInfo {
  title: string;
  category: Category;
  set: number;
  issue: string;
  libs: string[];
}

const PREFIX = '../../tasks/';

const under = (folder: string): FileMap =>
  Object.fromEntries(
    Object.entries(raw)
      .filter(([path]) => path.startsWith(`${PREFIX}${folder}/`))
      .map(([path, text]) => [path.slice(PREFIX.length + folder.length + 1), text]),
  );

const at = (folder: string, files: FileMap): FileMap =>
  Object.fromEntries(Object.entries(files).map(([path, text]) => [`${folder}/${path}`, text]));

const ORDER = ['dep-a', 'syn-a', 'ten-a', 'ten-b', 'syn-b', 'dep-b', 'syn-c', 'ten-c', 'dep-c', 'checkpoint'];

export const TASKS: DebugTask[] = ORDER.map((id) => {
  const all = under(id);
  const info = JSON.parse(all['task.json']!) as TaskInfo;
  const files = under(`${id}/workspace`);
  for (const library of info.libs) Object.assign(files, at(`site-packages/${library}`, under(`_shared/${library}`)));
  return {
    id,
    title: info.title,
    category: info.category,
    set: info.set,
    issue: info.issue,
    files,
    acceptance: at('acceptance', under(`${id}/acceptance`)),
    ...(all['seeded.json'] ? { seeded: JSON.parse(all['seeded.json']) as SeededFault } : {}),
  };
});

export const taskById = (id: string): DebugTask | undefined => TASKS.find((task) => task.id === id);
