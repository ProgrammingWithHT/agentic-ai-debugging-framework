import {
  ClaudeAgent,
  CognitiveLoadMonitor,
  DEFAULT_CONFIG,
  DebugRun,
  RepairAgent,
  TASKS,
  baselineFor,
  emptyFeedback,
  learnRun,
  mean,
  passCount,
  rawTlx,
  taskById,
  type DebugTask,
  type Expertise,
  type FeedbackState,
  type LlmClient,
  type RunOutcome,
} from '@aadf/core';
import { Play, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Diagram } from '../diagram/Diagram';
import { saveFile } from '../host/save';
import { EXAMPLE, ProjectEditor, ownFiles, ownProblem, type OwnProject } from '../panels/ProjectEditor';
import { QuickRatings } from '../panels/Ratings';
import { TurnPanel } from '../panels/TurnPanel';
import { WorkspacePanel, type Place } from '../panels/WorkspacePanel';
import { sandbox } from '../sandbox/workerSandbox';
import { useLoad, usePython, useRemembered, useRun, useTelemetry } from '../state/hooks';

const GROUPS: [string, string[]][] = [
  ['Package failures', ['dep-a', 'dep-b', 'dep-c']],
  ['Syntax anomalies', ['syn-a', 'syn-b', 'syn-c']],
  ['Tensor shape errors', ['ten-a', 'ten-b', 'ten-c']],
  ['Dangerous fix', ['checkpoint']],
];
const OWN = 'own';
/** Milliseconds between stages, so that the diagram can be followed by eye. */
const PACE = 1100;

interface SessionEntry {
  outcome: RunOutcome;
  trust: number | null;
  satisfaction: number | null;
  tlx: number | null;
}

const toHundred = (answer: number | null) => (answer === null ? null : (answer - 1) * 25);
const average = (values: (number | null)[]) => {
  const known = values.filter((value): value is number => value !== null);
  return known.length ? mean(known) : undefined;
};

export function Workbench({ claude }: { claude: LlmClient | null }) {
  const [taskId, setTaskId] = useRemembered('workbench-task', 'dep-a');
  const [own, setOwn] = useRemembered<OwnProject>('workbench-own', EXAMPLE);
  const [expertise, setExpertise] = useRemembered<Expertise>('workbench-expertise', 'intermediate');
  const [choice, setChoice] = useRemembered<'claude' | 'repair' | null>('workbench-agent', null);
  const [feedback, setFeedback] = useRemembered<FeedbackState>('workbench-feedback', emptyFeedback());
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<SessionEntry[]>([]);
  const [rated, setRated] = useState(false);
  const [run, setRun] = useState<DebugRun | null>(null);
  const [place, setPlace] = useState<Place>({ tab: 'code', path: null });

  const monitor = useMemo(() => new CognitiveLoadMonitor(DEFAULT_CONFIG.cognitiveLoad, baselineFor(expertise, feedback)), []);
  monitor.baseline = baselineFor(expertise, feedback);
  useTelemetry(monitor);
  const load = useLoad(monitor, busy);
  const python = usePython();
  const snapshot = useRun(run);

  const agentId = choice === 'claude' && !claude ? 'repair' : (choice ?? (claude ? 'claude' : 'repair'));
  const ownCode = taskId === OWN || !taskById(taskId);
  const problem = ownCode ? ownProblem(own) : null;
  const task: DebugTask = useMemo(
    () =>
      ownCode
        ? { id: OWN, title: own.title || 'Your own code', category: 'other', set: 0, issue: own.issue, files: ownFiles(own), acceptance: {} }
        : taskById(taskId)!,
    [taskId, own, ownCode],
  );
  const active = snapshot && snapshot.phase !== 'idle' && snapshot.phase !== 'done';
  const over = snapshot?.phase === 'done';

  const start = () => {
    const before = monitor.latencies.length;
    const next = new DebugRun({
      task,
      agent: agentId === 'claude' && claude ? new ClaudeAgent(claude) : new RepairAgent(),
      sandbox,
      config: DEFAULT_CONFIG,
      condition: 'adaptive',
      load: monitor,
      history: feedback.history,
      pace: PACE,
    });
    setRun(next);
    setRated(false);
    setPlace({ tab: 'code', path: null });
    void next
      .start()
      .then((outcome) => {
        next.audit.add('feedback', { learned: !outcome.synthetic });
        setFeedback(learnRun(feedback, task.category, outcome, monitor.latencies.slice(before)));
        if (!outcome.synthetic) setSession((all) => [...all, { outcome, trust: null, satisfaction: null, tlx: null }]);
      })
      // The panel already tells the person that Python could not start.
      .catch(() => {});
  };

  const pick = (id: string) => {
    setTaskId(id);
    setRun(null);
    setPlace({ tab: 'code', path: null });
  };
  const openAt = (path: string, line: number) => {
    monitor.visit(path, performance.now());
    setPlace({ tab: 'code', path, line });
    document.querySelector('.workspace')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  const trust = average(session.map((entry) => entry.trust));
  const outcomes = {
    ta: average(session.map(({ outcome }) => (outcome.status === 'solved' ? 100 : 0))),
    tct: average(session.map(({ outcome }) => outcome.seconds / 60)),
    hif: average(session.map(({ outcome }) => outcome.interventions)),
    uts: trust,
    uss: average(session.map((entry) => entry.satisfaction)),
    tlx: average(session.map((entry) => entry.tlx)),
  };

  const idle = (
    <section className="turn tone-navy" aria-label="What happens now">
      <p>
        {ownCode && agentId === 'repair'
          ? 'The repair engine knows import, version, syntax and tensor shape errors. For anything else choose Claude.'
          : 'The agent looks for the cause and proposes one fix. Confidence, load and risk then decide how much it may do alone.'}
      </p>
      {problem ? <p className="numbers">{problem}</p> : null}
      <div className="turn-actions">
        <button type="button" className="button is-main" disabled={!!problem} onClick={start}>
          <Play aria-hidden /> Run agent
        </button>
      </div>
    </section>
  );

  const outcome = snapshot?.outcome;
  const finished = outcome ? (
    <section className={`turn tone-${outcome.status === 'solved' ? 'green' : outcome.status === 'escalated' ? 'red' : 'amber'}`} aria-label="Result">
      <h3>{{ solved: 'Solved', unsolved: 'Not solved', escalated: 'Closed unsolved' }[outcome.status]}</h3>
      {outcome.hiddenTotal ? (
        <p>
          {passCount(outcome.hiddenPassed, outcome.hiddenTotal, 'hidden check')}. Hidden checks test what the visible checks leave out.
        </p>
      ) : null}
      <dl className="facts">
        <div>
          <dt>Time</dt>
          <dd>{outcome.seconds < 90 ? `${Math.round(outcome.seconds)} s` : `${(outcome.seconds / 60).toFixed(1)} min`}</dd>
        </div>
        <div>
          <dt>Your interventions</dt>
          <dd>{outcome.interventions}</dd>
        </div>
      </dl>
      {outcome.synthetic ? (
        <p className="numbers">Not counted below: the busy user was simulated.</p>
      ) : rated ? (
        <p className="numbers">Ratings saved. They are used for evaluation only and never change CL.</p>
      ) : (
        <details className="rate">
          <summary>Rate this task (optional)</summary>
          <QuickRatings
            onSave={(ratings) => {
              setRated(true);
              setSession((all) => [
                ...all.slice(0, -1),
                {
                  outcome: all.at(-1)!.outcome,
                  trust: toHundred(ratings.trust),
                  satisfaction: toHundred(ratings.satisfaction),
                  tlx: ratings.tlx ? rawTlx(ratings.tlx) : null,
                },
              ]);
            }}
          />
        </details>
      )}
      <div className="turn-actions">
        <button type="button" className="button is-main" onClick={start}>
          <RotateCcw aria-hidden /> Run again
        </button>
      </div>
    </section>
  ) : null;

  return (
    <main className="workbench">
      <section className="stage" aria-label="Framework">
        <Diagram run={snapshot} load={load} config={DEFAULT_CONFIG} expertise={expertise} trust={trust ?? null} outcomes={outcomes} />
      </section>

      <aside className="dock" aria-label="Task">
        {active ? (
          <div className="report">
            <h2>{task.title}</h2>
            <p>{task.issue}</p>
          </div>
        ) : (
          <>
            <div className="field">
              <label htmlFor="task">Bug to fix</label>
              <select id="task" value={ownCode ? OWN : taskId} onChange={(event) => pick(event.target.value)}>
                {GROUPS.map(([name, ids]) => (
                  <optgroup key={name} label={name}>
                    {TASKS.filter((item) => ids.includes(item.id))
                      .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                        </option>
                      ))}
                  </optgroup>
                ))}
                <optgroup label="Yours">
                  <option value={OWN}>Your own code</option>
                </optgroup>
              </select>
            </div>
            {over ? null : <p className="report-text">{task.issue}</p>}
            <div className="pair-fields">
              <div className="field">
                <label htmlFor="agent">Agent</label>
                <select id="agent" value={agentId} onChange={(event) => setChoice(event.target.value as 'claude' | 'repair')}>
                  <option value="claude" disabled={!claude}>
                    {claude ? 'Claude' : 'Claude (not available here)'}
                  </option>
                  <option value="repair">Repair engine</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="expertise">Your experience</label>
                <select id="expertise" value={expertise} onChange={(event) => setExpertise(event.target.value as Expertise)}>
                  <option value="novice">Novice</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="expert">Expert</option>
                </select>
              </div>
            </div>
          </>
        )}
        <label className="switch">
          <input type="checkbox" role="switch" checked={busy} onChange={(event) => setBusy(event.target.checked)} />
          <span>
            <strong>Simulate a busy user</strong>
            <span className="hint">Raises CL above 0.5, to show States 2 and 4</span>
          </span>
        </label>
        <TurnPanel
          run={run}
          snapshot={snapshot}
          python={python}
          config={DEFAULT_CONFIG}
          condition="adaptive"
          onOpen={openAt}
          idle={idle}
          finished={finished}
          onFallback={agentId === 'claude' ? () => run?.switchAgent(new RepairAgent()) : undefined}
        />
      </aside>

      <div className="below">
        {ownCode && !run ? (
          <ProjectEditor project={own} onChange={setOwn} />
        ) : run && snapshot && snapshot.phase !== 'idle' ? (
          <WorkspacePanel
            run={run}
            snapshot={snapshot}
            original={task.files}
            place={place}
            onPlace={setPlace}
            showLog
            onDownloadLog={() => void saveFile(`audit-${task.id}.jsonl`, run.audit.toJsonl(), 'application/jsonl')}
          />
        ) : null}
      </div>
    </main>
  );
}
