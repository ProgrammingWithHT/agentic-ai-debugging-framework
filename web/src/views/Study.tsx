import {
  ClaudeAgent,
  CognitiveLoadMonitor,
  CONDITION_DETAILS,
  CONDITION_NAMES,
  DEFAULT_CONFIG,
  DebugRun,
  RepairAgent,
  SATISFACTION_ITEMS,
  TASKS,
  TRUST_ITEMS,
  baselineFor,
  emptyFeedback,
  learnRun,
  likertScore,
  studyPlan,
  taskById,
  type AuditEntry,
  type Condition,
  type ConditionRating,
  type Expertise,
  type FeedbackState,
  type LlmClient,
  type Observation,
  type RunOutcome,
  type TlxAnswers,
} from '@aadf/core';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { saveFile } from '../host/save';
import type { DataStore } from '../host/store';
import { Likert, TlxForm, emptyTlx, isTlxComplete, type OpenTlx } from '../panels/Ratings';
import { TurnPanel } from '../panels/TurnPanel';
import { WorkspacePanel, type Place } from '../panels/WorkspacePanel';
import { sandbox } from '../sandbox/workerSandbox';
import { usePython, useRemembered, useRun, useTelemetry } from '../state/hooks';

/** The same short pause between agent stages in all three conditions. */
const PACE = 700;

/** What participants read about each way of working. It does not name the condition. */
const BRIEFING: Record<Condition, string> = {
  static: 'The agent works on its own and changes the code straight away. It explains its work only when you open the explanation.',
  rules: 'The agent asks for your approval before every change. When it is not sure, it shows you more details.',
  adaptive: 'The agent decides how much it does on its own. Sometimes it works quietly, sometimes it asks you, and sometimes it stops.',
};

interface Progress {
  session: string;
  participant: number;
  expertise: Expertise;
  agent: 'repair' | 'claude';
  seeded: boolean;
  step: 'consent' | 'briefing' | 'task' | 'tlx' | 'ratings' | 'debrief';
  block: number;
  position: number;
  feedback: FeedbackState;
  /** The finished task that still waits for its NASA-TLX answers. */
  pending: { outcome: RunOutcome; audit: AuditEntry[]; finishedAt: string } | null;
  /** A copy for the participant or for hosts without shared storage. */
  observations: Observation[];
  ratings: ConditionRating[];
}

export function Study({ store, claude, onFocus }: { store: DataStore | null; claude: LlmClient | null; onFocus(on: boolean): void }) {
  const [progress, setProgress] = useRemembered<Progress | null>('study-progress', null);
  const running = !!progress;
  useEffect(() => {
    onFocus(running);
    return () => onFocus(false);
  }, [running, onFocus]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [progress?.step, progress?.block, progress?.position]);

  if (!store) return <main className="page" />;
  if (!progress) return <Setup store={store} claude={claude} onStart={setProgress} />;
  return <Session progress={progress} store={store} claude={claude} onProgress={setProgress} />;
}

// -- researcher ---------------------------------------------------------------

function Setup({ store, claude, onStart }: { store: DataStore; claude: LlmClient | null; onStart(progress: Progress): void }) {
  const [participant, setParticipant] = useState(1);
  const [expertise, setExpertise] = useState<Expertise>('intermediate');
  const [agent, setAgent] = useState<'repair' | 'claude'>('repair');
  const [seeded, setSeeded] = useState(true);
  const [taken, setTaken] = useState<Set<number>>(new Set());
  useEffect(() => {
    // Offers the next free number. Not possible where only the researcher may read results.
    store.load().then(
      ({ observations }) => {
        const used = new Set(observations.map((o) => o.participant));
        setTaken(used);
        let next = 1;
        while (used.has(next)) next++;
        setParticipant(next);
      },
      () => {},
    );
  }, [store]);
  const plan = studyPlan(participant || 1, TASKS);

  return (
    <main className="page">
      <header className="page-head">
        <h2>Set up a study session</h2>
        <p>
          For the researcher. One participant fixes nine bugs: three with each of three ways of working. Order and tasks follow a Latin square, so 12 participants give 108 observations. Results are kept {store.place}.
        </p>
      </header>
      <div className="setup">
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            onStart({
              session: crypto.randomUUID().slice(0, 8),
              participant,
              expertise,
              agent: agent === 'claude' && !claude ? 'repair' : agent,
              seeded,
              step: 'consent',
              block: 0,
              position: 0,
              feedback: emptyFeedback(),
              pending: null,
              observations: [],
              ratings: [],
            });
          }}
        >
          <div className="field">
            <label htmlFor="participant">Participant number</label>
            <input
              id="participant"
              type="number"
              min={1}
              max={999}
              required
              value={participant || ''}
              onChange={(event) => setParticipant(Math.floor(Number(event.target.value)))}
            />
            {taken.has(participant) ? <p className="warn">This number has results already. Use another one, or both people will be counted as one.</p> : <p className="hint">Use a number only. Keep names elsewhere.</p>}
          </div>
          <div className="field">
            <label htmlFor="study-expertise">Experience with Python debugging</label>
            <select id="study-expertise" value={expertise} onChange={(event) => setExpertise(event.target.value as Expertise)}>
              <option value="novice">Novice</option>
              <option value="intermediate">Intermediate</option>
              <option value="expert">Expert</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="study-agent">Agent</label>
            <select id="study-agent" value={agent} onChange={(event) => setAgent(event.target.value as 'repair' | 'claude')}>
              <option value="repair">Repair engine: same behaviour for everyone</option>
              <option value="claude" disabled={!claude}>
                Claude: answers differ from person to person
              </option>
            </select>
          </div>
          <label className="switch">
            <input type="checkbox" role="switch" checked={seeded} onChange={(event) => setSeeded(event.target.checked)} />
            <span>
              <strong>Plant one wrong fix per part</strong>
              <span className="hint">The seeded-error protocol of the thesis. Participants are told afterwards, on the last page. This needs ethics approval.</span>
            </span>
          </label>
          <button type="submit" className="button is-main">
            Start session
          </button>
        </form>

        <details className="plan-box">
          <summary>Plan for participant {participant || 1} (researcher only)</summary>
          <p className="hint">It names the conditions and the planted fixes, so close it before you hand over the screen.</p>
          <ol className="plan">
            {plan.map((block, index) => (
              <li key={block.condition}>
                <strong>
                  {index + 1}. {CONDITION_NAMES[block.condition]}
                </strong>
                <span>{CONDITION_DETAILS[block.condition]}</span>
                <ul>
                  {block.tasks.map((item) => (
                    <li key={item.id}>
                      {taskById(item.id)!.title}
                      {item.seeded && seeded ? <b className="warn"> wrong first fix</b> : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </details>
      </div>
    </main>
  );
}

// -- participant ----------------------------------------------------------------

function Session({
  progress,
  store,
  claude,
  onProgress,
}: {
  progress: Progress;
  store: DataStore;
  claude: LlmClient | null;
  onProgress(progress: Progress | null): void;
}) {
  const { block, position, step } = progress;
  const plan = useMemo(() => studyPlan(progress.participant, TASKS), [progress.participant]);
  const current = plan[block]!;
  const item = current.tasks[position]!;
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');
  const update = (change: Partial<Progress>) => onProgress({ ...progress, ...change });

  /** Saves first and moves on only when that worked. */
  const save = async (work: () => Promise<void>, next: Partial<Progress>) => {
    try {
      await work();
      setError('');
      update(next);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Saving did not work.');
    }
  };

  const finishTlx = (tlx: TlxAnswers) => {
    const task = taskById(item.id)!;
    const observation: Observation = {
      id: `p${progress.participant}-${progress.session}-${task.id}`,
      participant: progress.participant,
      expertise: progress.expertise,
      condition: current.condition,
      block: block + 1,
      position: position + 1,
      task: task.id,
      category: task.category,
      agent: progress.agent,
      seeded: progress.seeded && item.seeded,
      finishedAt: progress.pending!.finishedAt,
      outcome: progress.pending!.outcome,
      audit: progress.pending!.audit,
      tlx,
    };
    const last = position === current.tasks.length - 1;
    void save(() => store.addObservation(observation), {
      pending: null,
      observations: [...progress.observations, observation],
      step: last ? 'ratings' : 'task',
      position: last ? position : position + 1,
    });
  };

  const finishRatings = (trust: number[], satisfaction: number[]) => {
    const rating: ConditionRating = {
      id: `p${progress.participant}-${progress.session}-${current.condition}`,
      participant: progress.participant,
      condition: current.condition,
      trust,
      satisfaction,
      uts: likertScore(trust),
      uss: likertScore(satisfaction),
      finishedAt: new Date().toISOString(),
    };
    const last = block === plan.length - 1;
    void save(() => store.addRating(rating), {
      ratings: [...progress.ratings, rating],
      step: last ? 'debrief' : 'briefing',
      block: last ? block : block + 1,
      position: last ? position : 0,
    });
  };

  const download = () =>
    void saveFile(
      `results-participant-${progress.participant}.json`,
      JSON.stringify({ observations: progress.observations, ratings: progress.ratings }),
      'application/json',
    );

  const where = step === 'consent' || step === 'debrief' ? '' : `Part ${block + 1} of 3${step === 'task' || step === 'tlx' ? `, task ${position + 1} of 3` : ''}`;
  const problem = error ? (
    <div className="turn tone-red" role="alert">
      <h3>Your answers are not saved yet</h3>
      <p>{error}. Press the button again. If it keeps failing, download your results so far and give the file to the researcher.</p>
      <button type="button" className="button is-small" onClick={download}>
        Download my results
      </button>
    </div>
  ) : null;

  return (
    <>
      <div className="session-bar">
        <span>{where}</span>
        {leaving ? (
          <span className="row">
            Leave the study? Finished tasks stay saved.
            <button type="button" className="button is-small" onClick={() => onProgress(null)}>
              Leave
            </button>
            <button type="button" className="button is-small" onClick={() => setLeaving(false)}>
              Stay
            </button>
          </span>
        ) : (
          <button type="button" className="link" onClick={() => setLeaving(true)}>
            Leave study
          </button>
        )}
      </div>
      {content()}
    </>
  );

  function content(): ReactNode {
    switch (step) {
      case 'consent':
        return <Consent seeded={progress.seeded} onAgree={() => update({ step: 'briefing' })} />;
      case 'briefing':
        return (
          <main className="page is-narrow">
            <h2>Part {block + 1} of 3</h2>
            <p>{BRIEFING[current.condition]}</p>
            <p>You get three bugs. For each one, work with the agent until you are happy with the code, then press “Finish task”. You can always look at the change, edit the code, run the checks, or undo what the agent did.</p>
            <button type="button" className="button is-main" onClick={() => update({ step: 'task' })}>
              Start part {block + 1}
            </button>
          </main>
        );
      case 'task':
        return (
          <TaskStage
            key={`${block}-${position}`}
            progress={progress}
            claude={claude}
            taskId={item.id}
            condition={current.condition}
            seeded={progress.seeded && item.seeded}
            onDone={(outcome, audit, latencies) =>
              update({
                step: 'tlx',
                pending: { outcome, audit, finishedAt: new Date().toISOString() },
                feedback: learnRun(progress.feedback, taskById(item.id)!.category, outcome, latencies),
              })
            }
          />
        );
      case 'tlx':
        return <TlxStep key={`${block}-${position}`} problem={problem} onSave={finishTlx} />;
      case 'ratings':
        return <RatingStep key={block} part={block + 1} problem={problem} onSave={finishRatings} />;
      case 'debrief': {
        const planted = plan.flatMap((entry) => entry.tasks).filter((entry) => entry.seeded && progress.seeded);
        return (
          <main className="page is-narrow">
            <h2>Thank you. That was the last task.</h2>
            {planted.length ? (
              <>
                <p>
                  There is one thing we could not tell you before. In three tasks the first fix of the agent was wrong on purpose. We wanted to see how people deal with an agent that makes mistakes. If you accepted one of these fixes, that says something about the agent and not about you.
                </p>
                <ul className="bullets">
                  {planted.map((entry) => (
                    <li key={entry.id}>
                      <strong>{taskById(entry.id)!.title}.</strong> The planted fix was “{taskById(entry.id)!.seeded!.title}”.
                    </li>
                  ))}
                </ul>
                <p>You may still ask the researcher to delete your results.</p>
              </>
            ) : null}
            <div className="row">
              <button type="button" className="button is-main" onClick={() => onProgress(null)}>
                Finish
              </button>
              <button type="button" className="button" onClick={download}>
                Download my results
              </button>
            </div>
            {store.shared ? null : (
              <p className="hint">
                For the researcher: these results are only {store.place}. Download the file and add it on the Outcomes page of the computer where you collect the data.
              </p>
            )}
          </main>
        );
      }
    }
  }
}

function Consent({ seeded, onAgree }: { seeded: boolean; onAgree(): void }) {
  const [agreed, setAgreed] = useState(false);
  return (
    <main className="page is-narrow">
      <h2>About this study</h2>
      <p>We study how people and a debugging agent share the work. You will fix nine small bugs in Python projects with the help of an agent. It takes about an hour.</p>
      <h3>What is recorded</h3>
      <ul className="bullets">
        <li>How long you take, and what you approve, reject, edit or undo.</li>
        <li>How often you click or type, how long you take to answer, and when you go back. The text you type is not recorded.</li>
        <li>Your answers to short questions about workload, trust and satisfaction.</li>
      </ul>
      <p>Results are stored under a number, not your name. Taking part is voluntary, and you can stop at any time.</p>
      {seeded ? <p>Some details of the study can only be explained at the end. You will read them on the last page.</p> : null}
      <label className="switch is-check">
        <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
        <span>I have read this and I want to take part.</span>
      </label>
      <button type="button" className="button is-main" disabled={!agreed} onClick={onAgree}>
        Continue
      </button>
    </main>
  );
}

function TaskStage({
  progress,
  claude,
  taskId,
  condition,
  seeded,
  onDone,
}: {
  progress: Progress;
  claude: LlmClient | null;
  taskId: string;
  condition: Condition;
  seeded: boolean;
  onDone(outcome: RunOutcome, audit: AuditEntry[], latencies: number[]): void;
}) {
  const task = taskById(taskId)!;
  const [place, setPlace] = useState<Place>({ tab: 'code', path: null });
  const [monitor] = useState(() => new CognitiveLoadMonitor(DEFAULT_CONFIG.cognitiveLoad, baselineFor(progress.expertise, progress.feedback)));
  useTelemetry(monitor);
  const [run, setRun] = useState<DebugRun | null>(null);
  const snapshot = useRun(run);
  const python = usePython();
  useEffect(() => {
    // Ready before the clock of the first task starts.
    void sandbox.start().catch(() => {});
    // Keeps the smoothed CL up to date between decisions.
    const timer = setInterval(() => monitor.read(performance.now()), 1000);
    return () => clearInterval(timer);
  }, [monitor]);

  const start = () => {
    const next = new DebugRun({
      task,
      agent: progress.agent === 'claude' && claude ? new ClaudeAgent(claude) : new RepairAgent(),
      sandbox,
      config: DEFAULT_CONFIG,
      condition,
      load: monitor,
      history: progress.feedback.history,
      seeded,
      pace: PACE,
    });
    setRun(next);
    void next
      .start()
      .then((outcome) => onDone(outcome, next.audit.entries, monitor.latencies))
      .catch(() => {});
  };

  return (
    <main className="task-stage">
      <aside className="dock">
        <div className="report">
          <h2>{task.title}</h2>
          <p>{task.issue}</p>
        </div>
        <TurnPanel
          run={run}
          snapshot={snapshot}
          python={python}
          config={DEFAULT_CONFIG}
          condition={condition}
          onOpen={(path, line) => setPlace({ tab: 'code', path, line })}
          idle={
            <section className="turn tone-navy">
              <p>Read the report first. The time starts when you start the agent.</p>
              <button type="button" className="button is-main" disabled={python.status !== 'ready'} onClick={start}>
                {python.status === 'loading' ? `Getting ready, ${Math.round(python.share * 100)}%` : python.status === 'failed' ? 'Python could not start' : 'Start the agent'}
              </button>
            </section>
          }
          finished={<p className="hint">Saving.</p>}
          onFallback={progress.agent === 'claude' ? () => run?.switchAgent(new RepairAgent()) : undefined}
        />
      </aside>
      <div>
        {run && snapshot && snapshot.phase !== 'idle' ? (
          <WorkspacePanel run={run} snapshot={snapshot} original={task.files} place={place} onPlace={setPlace} showLog={false} />
        ) : null}
      </div>
    </main>
  );
}

function TlxStep({ problem, onSave }: { problem: ReactNode; onSave(answers: TlxAnswers): void }) {
  const [answers, setAnswers] = useState<OpenTlx>(emptyTlx);
  const complete = isTlxComplete(answers);
  return (
    <main className="page is-narrow">
      <h2>How was this task?</h2>
      <p>Think only of the task you just finished. Move each slider to where it fits.</p>
      <TlxForm value={answers} onChange={setAnswers} />
      {problem}
      <button type="button" className="button is-main" disabled={!complete} onClick={() => complete && onSave(answers)}>
        Save and go on
      </button>
      {complete ? null : <p className="hint">{Object.values(answers).filter((value) => value === null).length} still to answer.</p>}
    </main>
  );
}

function RatingStep({ part, problem, onSave }: { part: number; problem: ReactNode; onSave(trust: number[], satisfaction: number[]): void }) {
  const [trust, setTrust] = useState<(number | null)[]>(() => TRUST_ITEMS.map(() => null));
  const [satisfaction, setSatisfaction] = useState<(number | null)[]>(() => SATISFACTION_ITEMS.map(() => null));
  const open = [...trust, ...satisfaction].filter((value) => value === null).length;
  const list = (items: string[], values: (number | null)[], set: (values: (number | null)[]) => void) =>
    items.map((statement, index) => (
      <Likert key={statement} statement={statement} value={values[index]!} onChange={(value) => set(values.map((old, i) => (i === index ? value : old)))} />
    ));
  return (
    <main className="page is-narrow">
      <h2>How was working with the agent in part {part}?</h2>
      <p>Think of all three tasks of this part.</p>
      <div className="stack is-wide">{list(TRUST_ITEMS, trust, setTrust)}</div>
      <div className="stack is-wide">{list(SATISFACTION_ITEMS, satisfaction, setSatisfaction)}</div>
      {problem}
      <button type="button" className="button is-main" disabled={open > 0} onClick={() => onSave(trust as number[], satisfaction as number[])}>
        Save and go on
      </button>
      {open ? <p className="hint">{open} still to answer.</p> : null}
    </main>
  );
}
