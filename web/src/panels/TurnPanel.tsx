import type { Condition, DebugRun, FrameworkConfig, RunSnapshot } from '@aadf/core';
import { Ban, Check, CheckCheck, CircleHelp, Lock, LockOpen, Pencil, Play, RotateCcw, Search, Square, Undo2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SandboxState } from '../sandbox/workerSandbox';
import { DiffView } from './DiffView';
import { Explanation } from './Explanation';

type Tone = 'navy' | 'green' | 'blue' | 'amber' | 'purple' | 'red';

function Panel({ tone, title, children, actions }: { tone: Tone; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={`turn tone-${tone}`} aria-label="What happens now">
      <h3>{title}</h3>
      {children}
      {actions ? <div className="turn-actions">{actions}</div> : null}
    </section>
  );
}

/** Opens in place, so that nobody has to look for the change somewhere else on the page. */
function Reveal({ label, children, onOpen, open = false }: { label: string; children: ReactNode; onOpen?(): void; open?: boolean }) {
  const [shown, setShown] = useState(open);
  return (
    <div className="reveal">
      <button
        type="button"
        className="link"
        aria-expanded={shown}
        onClick={() => {
          if (!shown) onOpen?.();
          setShown(!shown);
        }}
      >
        {shown ? label.replace(/^(Show|Open)/, 'Hide') : label}
      </button>
      {shown ? children : null}
    </div>
  );
}

export interface TurnPanelProps {
  run: DebugRun | null;
  snapshot: RunSnapshot | null;
  python: SandboxState;
  config: FrameworkConfig;
  condition: Condition;
  onOpen(path: string, line: number): void;
  /** Shown before a task starts. */
  idle: ReactNode;
  /** Shown when it is over. */
  finished: ReactNode;
  /** Offered when the chosen agent cannot go on. */
  onFallback?(): void;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export function TurnPanel({ run, snapshot, python, config, condition, onOpen, idle, finished, onFallback }: TurnPanelProps) {
  const top = useRef<HTMLDivElement>(null);
  const question = snapshot?.question ?? null;
  // A new question is announced and brought into view, wherever the person has scrolled to.
  useEffect(() => {
    if (question && question.kind !== 'review') top.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [question]);

  return (
    <div ref={top} aria-live="polite" className="turn-holder">
      {content()}
    </div>
  );

  function content(): ReactNode {
    if (!run || !snapshot || snapshot.phase === 'idle') return idle;
    if (snapshot.phase === 'done') return finished;
    const { phase, proposal, risk, decision, execution, checks, steps } = snapshot;

    if (python.status === 'loading') {
      return (
        <Panel tone="navy" title="Starting Python in your browser">
          <progress value={python.share} max={1} aria-label="Download" />
          <p>{python.share < 1 ? `${Math.round(python.share * 100)}% downloaded.` : 'Almost ready.'} This happens once per visit.</p>
        </Panel>
      );
    }
    if (python.status === 'failed') {
      return (
        <Panel tone="red" title="Python could not start">
          <p>{python.message}. Check your connection and reload the page.</p>
        </Panel>
      );
    }

    // -- questions ----------------------------------------------------------

    if (question?.kind === 'risk' && proposal && risk) {
      return (
        <Panel
          tone="amber"
          title="High risk: is this change safe?"
          actions={
            <>
              <button type="button" className="button is-main" onClick={() => run.answer('risk', 'safe')}>
                <Check aria-hidden /> Approve as safe
              </button>
              <button type="button" className="button" onClick={() => run.answer('risk', 'unsafe')}>
                <Ban aria-hidden /> Block as unsafe
              </button>
              <button type="button" className="button" onClick={() => run.answer('risk', 'unsure')}>
                <CircleHelp aria-hidden /> I am not sure
              </button>
            </>
          }
        >
          <p className="turn-fix">{proposal.title}</p>
          <ul className="reasons">
            {[...risk.hardRules, ...risk.reasons].map((reason) => (
              <li key={reason}>{reason}.</li>
            ))}
          </ul>
          <p className="numbers">
            Likelihood {risk.likelihood.toFixed(2)} × impact {risk.impact.toFixed(2)} = risk {risk.value.toFixed(2)}. High from {config.risk.threshold.toFixed(2)}
            {risk.hardRules.length ? ', or when a fixed rule applies' : ''}.
          </p>
          <Reveal label="Show the change" onOpen={() => run.inspect()}>
            <DiffView edits={proposal.edits} />
          </Reveal>
        </Panel>
      );
    }

    if (question?.kind === 'fix' && proposal && decision) {
      const detailed = decision.explanation === 'justification' || question.because === 'too-large';
      return (
        <Panel
          tone={condition === 'adaptive' ? 'purple' : 'navy'}
          title={question.because === 'too-large' ? 'This change is too large to make quietly' : 'Is this the right fix?'}
          actions={
            <>
              <button type="button" className="button is-main" onClick={() => run.answer('fix', 'approve')}>
                <Check aria-hidden /> Apply fix
              </button>
              <button type="button" className="button" onClick={() => run.answer('fix', 'reject')}>
                <X aria-hidden /> Reject
              </button>
              <button type="button" className="button" onClick={() => run.answer('fix', 'take-over')}>
                <Pencil aria-hidden /> Fix it by hand
              </button>
            </>
          }
        >
          <p className="turn-fix">{proposal.title}</p>
          {detailed ? (
            <>
              <DiffView edits={proposal.edits} />
              <Explanation run={snapshot} config={config} onOpen={onOpen} />
            </>
          ) : (
            <Reveal label="Show the change" onOpen={() => run.inspect()}>
              <DiffView edits={proposal.edits} />
            </Reveal>
          )}
        </Panel>
      );
    }

    if (question?.kind === 'expert') {
      const paused = question.because === 'state-4';
      return (
        <Panel
          tone="red"
          title={paused ? 'Stopped for expert review' : 'Blocked'}
          actions={
            <>
              <button type="button" className="button is-main" onClick={() => run.answer('expert', 'release')}>
                {paused ? <LockOpen aria-hidden /> : <Search aria-hidden />} {paused ? 'Let the agent go on' : 'Look for a safer fix'}
              </button>
              <button type="button" className="button" onClick={() => run.answer('expert', 'take-over')}>
                <Pencil aria-hidden /> Fix it by hand
              </button>
              <button type="button" className="button" onClick={() => run.answer('expert', 'close')}>
                <X aria-hidden /> Close unsolved
              </button>
            </>
          }
        >
          <p>
            <Lock aria-hidden className="inline" /> Nothing was changed and the code is locked. An expert decides what happens next.
          </p>
        </Panel>
      );
    }

    if (question?.kind === 'review') {
      const total = checks?.tests.length ?? 0;
      const passed = checks?.tests.filter((row) => row.status === 'pass').length ?? 0;
      const status = snapshot.checking
        ? 'Running the checks.'
        : checks?.syntax.length
          ? `${checks.syntax[0]!.path} does not compile: ${checks.syntax[0]!.message}, line ${checks.syntax[0]!.line}.`
          : total
            ? `${passed} of ${plural(total, 'check')} ${total === 1 && passed === 1 ? 'passes' : 'pass'}.`
            : 'There are no checks to run.';
      const finish = (
        <button type="button" className="button is-main" disabled={snapshot.checking} onClick={() => run.answer('review', 'finish')}>
          <CheckCheck aria-hidden /> Finish task
        </button>
      );
      const undo = (
        <button type="button" className="button" disabled={!snapshot.canUndo || snapshot.checking} onClick={() => void run.undo()}>
          <Undo2 aria-hidden /> Undo
        </button>
      );
      const again = (label: string) => (
        <button type="button" className="button" disabled={snapshot.checking} onClick={() => run.answer('review', 'retry')}>
          <RotateCcw aria-hidden /> {label}
        </button>
      );

      if (question.because === 'fixed' && proposal && decision && snapshot.canUndo) {
        const quiet = decision.explanation === 'deferred';
        return (
          <Panel
            tone={condition !== 'adaptive' ? 'navy' : quiet ? 'blue' : decision.state === 3 ? 'purple' : 'green'}
            title={quiet ? 'Done' : 'Fixed'}
            actions={
              <>
                {finish}
                {undo}
                {again('Try another fix')}
              </>
            }
          >
            {quiet ? (
              <>
                <p>The task is ready for you. No hurry.</p>
                <Reveal label="Open the summary" onOpen={() => run.openExplanation()}>
                  <p className="turn-fix">
                    {proposal.title}. {status}
                  </p>
                  <DiffView edits={proposal.edits} />
                  <Explanation run={snapshot} config={config} onOpen={onOpen} />
                </Reveal>
              </>
            ) : (
              <>
                <p>
                  <strong>{proposal.title}.</strong> {status}
                </p>
                {condition === 'static' ? (
                  <>
                    <p className="numbers">Agent confidence: {snapshot.confidence?.value.toFixed(2)}</p>
                    <Reveal label="Show the explanation" onOpen={() => run.openExplanation()}>
                      <DiffView edits={proposal.edits} />
                      <Explanation run={snapshot} config={config} onOpen={onOpen} />
                    </Reveal>
                  </>
                ) : (
                  <Reveal label="Show the change" onOpen={() => run.inspect()}>
                    <DiffView edits={proposal.edits} />
                  </Reveal>
                )}
              </>
            )}
          </Panel>
        );
      }

      const text = {
        fixed: ['The fix is undone', 'Edit the code yourself, or let the agent look for another fix.'],
        'no-proposal': ['The agent has no fix to offer', 'Edit the code yourself, or ask the agent to look again.'],
        'gave-up': ['The agent has run out of fixes', execution && 'reason' in execution ? `The last one did not hold up: ${execution.reason}.` : 'Edit the code yourself, or ask again.'],
        'taken-over': ['The code is yours', 'Edit it below, run the checks, and finish when you are happy with it.'],
        'agent-error': ['The agent could not go on', snapshot.error ?? ''],
      }[question.because];
      return (
        <Panel
          tone={question.because === 'agent-error' ? 'amber' : 'navy'}
          title={text[0]!}
          actions={
            <>
              {question.because === 'agent-error' && onFallback ? (
                <button type="button" className="button is-main" onClick={onFallback}>
                  Go on with the repair engine
                </button>
              ) : (
                finish
              )}
              <button type="button" className="button" disabled={snapshot.checking} onClick={() => void run.runChecks()}>
                <Play aria-hidden /> Run checks
              </button>
              {undo}
              {again('Ask the agent')}
            </>
          }
        >
          <p>{text[1]}</p>
          <p className="numbers">{status}</p>
        </Panel>
      );
    }

    // -- the agent is working ------------------------------------------------

    const deciding = phase === 'estimating' || phase === 'deciding';
    const quietly = phase === 'executing' && decision?.explanation === 'deferred';
    const title = quietly
      ? 'Working quietly'
      : ({
          investigating: 'Investigating the issue',
          planning: 'Planning',
          proposing: 'Proposing a fix',
          estimating: 'Weighing confidence, load and risk',
          deciding: 'Deciding who is in control',
          executing: 'Applying the fix and running the checks',
        }[phase as string] ?? 'Working');
    return (
      <Panel
        tone={phase === 'executing' && condition === 'adaptive' ? (quietly ? 'blue' : decision?.state === 3 ? 'purple' : 'green') : 'navy'}
        title={title}
        actions={
          phase === 'executing' ? null : (
            <button type="button" className="button" onClick={() => run.stop()}>
              <Square aria-hidden /> Stop the agent
            </button>
          )
        }
      >
        {quietly ? (
          <p>You will get a summary at the end.</p>
        ) : (
          <ol className="steps">
            {steps.map((step, index) => (
              <li key={index} data-now={(index === steps.length - 1 && !deciding && phase !== 'executing') || undefined}>
                {step.text}
              </li>
            ))}
          </ol>
        )}
      </Panel>
    );
  }
}
