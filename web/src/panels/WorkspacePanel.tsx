import type { DebugRun, RunSnapshot } from '@aadf/core';
import { FilePlus2, Lock, Package, Play } from 'lucide-react';
import { useState } from 'react';
import { CheckList } from './CheckList';
import { CodeEditor } from './CodeEditor';
import { DiffView } from './DiffView';
import { LogTable } from './LogTable';

export type WorkspaceTab = 'code' | 'change' | 'checks' | 'log';
export interface Place {
  tab: WorkspaceTab;
  path: string | null;
  line?: number;
}

const isPackage = (path: string) => path.startsWith('site-packages/');

export function WorkspacePanel({
  run,
  snapshot,
  original,
  place,
  onPlace,
  showLog,
  onDownloadLog,
}: {
  run: DebugRun;
  snapshot: RunSnapshot;
  original: Record<string, string>;
  place: Place;
  onPlace(place: Place): void;
  /** The log names every estimate. Study participants must not see it. */
  showLog: boolean;
  onDownloadLog?(): void;
}) {
  const { files, checks, proposal } = snapshot;
  const [packages, setPackages] = useState(false);
  const editable = snapshot.question?.kind === 'review';
  const paths = Object.keys(files).filter((path) => !isPackage(path) && (files[path]!.trim() || !path.endsWith('__init__.py')));
  const installed = Object.keys(files).filter(isPackage);
  const path = place.path && files[place.path] !== undefined ? place.path : (paths.find((p) => !/^tests?\//.test(p)) ?? paths[0] ?? null);

  const open = (next: Place) => {
    if (next.tab !== place.tab || (next.path && next.path !== path)) {
      run.options.load.visit(next.tab === 'code' ? (next.path ?? 'code') : next.tab, performance.now());
    }
    if (next.tab === 'change' && place.tab !== 'change') run.inspect();
    onPlace(next);
  };
  const failing = checks?.tests.filter((row) => row.status !== 'pass').length ?? 0;
  const tabs: [WorkspaceTab, string][] = [
    ['code', 'Code'],
    ['change', 'Proposed change'],
    ['checks', checks ? `Checks (${checks.tests.length - failing} of ${checks.tests.length} pass)` : 'Checks'],
    ...(showLog ? [['log', 'Audit log'] as [WorkspaceTab, string]] : []),
  ];

  const file = (name: string) => (
    <li key={name}>
      <button type="button" aria-current={name === path || undefined} onClick={() => open({ tab: 'code', path: name })}>
        {name.replace('site-packages/', '')}
        {files[name] !== original[name] ? <span className="changed" title="Changed">changed</span> : null}
      </button>
    </li>
  );

  return (
    <section className="workspace" aria-label="Project">
      <div className="tabs scroll" role="tablist" aria-label="Project views">
        {tabs.map(([id, name]) => (
          <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={place.tab === id} aria-controls="workspace-view" onClick={() => open({ tab: id, path })}>
            {name}
          </button>
        ))}
      </div>
      <div id="workspace-view" role="tabpanel" aria-labelledby={`tab-${place.tab}`} className="workspace-view">
        {place.tab === 'code' && path ? (
          <div className="code-pane">
            <nav aria-label="Files">
              <ul>{paths.map(file)}</ul>
              {installed.length ? (
                <>
                  <button type="button" className="packages" aria-expanded={packages} onClick={() => setPackages(!packages)}>
                    <Package aria-hidden /> Installed packages
                  </button>
                  {packages ? <ul>{installed.map(file)}</ul> : null}
                </>
              ) : null}
            </nav>
            <div className="code-main">
              <div className="code-bar">
                <code>{path}</code>
                <span id="editor-hint">
                  {snapshot.locked ? (
                    <>
                      <Lock aria-hidden /> Locked until an expert decides
                    </>
                  ) : editable ? (
                    'You can edit. Ctrl+Enter runs the checks. Esc, then Tab, leaves the editor.'
                  ) : (
                    'Read only while the agent has the code'
                  )}
                </span>
                {editable ? (
                  <button type="button" className="button is-small" disabled={snapshot.checking} onClick={() => void run.runChecks()}>
                    <Play aria-hidden /> Run checks
                  </button>
                ) : null}
              </div>
              <CodeEditor
                path={path}
                value={files[path]!}
                editable={editable && !isPackage(path)}
                line={place.line}
                onSave={(text) => run.editFile(path, text)}
                onRunChecks={() => void run.runChecks()}
              />
            </div>
          </div>
        ) : null}
        {place.tab === 'code' && !path ? (
          <p className="empty">
            <FilePlus2 aria-hidden /> This project has no files yet.
          </p>
        ) : null}
        {place.tab === 'change' ? (
          proposal && snapshot.decision?.mode !== 'stop' ? (
            <DiffView edits={proposal.edits} />
          ) : (
            <p className="empty">{snapshot.locked ? 'Nothing is shown while the task is stopped.' : 'The agent has not proposed a change yet.'}</p>
          )
        ) : null}
        {place.tab === 'checks' ? (
          <div className="stack">
            {editable ? (
              <button type="button" className="button is-small" disabled={snapshot.checking} onClick={() => void run.runChecks()}>
                <Play aria-hidden /> {snapshot.checking ? 'Running' : 'Run checks'}
              </button>
            ) : null}
            {checks ? <CheckList report={checks} /> : <p className="empty">The checks have not run yet.</p>}
          </div>
        ) : null}
        {place.tab === 'log' ? (
          run.audit.entries.length ? (
            <div className="stack">
              {onDownloadLog ? (
                <button type="button" className="button is-small" onClick={onDownloadLog}>
                  Download log
                </button>
              ) : null}
              <LogTable entries={run.audit.entries} />
            </div>
          ) : (
            <p className="empty">The log fills up while a task runs.</p>
          )
        ) : null}
      </div>
    </section>
  );
}
