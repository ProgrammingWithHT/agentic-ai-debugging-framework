import { type FrameworkConfig, type RunSnapshot, passCount, showAgainst } from '@aadf/core';

/**
 * Structured explanation: what, why, evidence, doubts, other options. Never the raw
 * reasoning of the model (thesis, section VII.D).
 */
export function Explanation({ run, config, onOpen }: { run: RunSnapshot; config: FrameworkConfig; onOpen(path: string, line: number): void }) {
  const { proposal, confidence, verdict } = run;
  if (!proposal || !confidence) return null;
  const limit = config.confidence.threshold;
  const doubts = [...confidence.notes.filter((note) => !note.startsWith('No track record')), proposal.uncertainty].filter(Boolean);
  const passed = verdict?.report.tests.filter((row) => row.status === 'pass').length ?? 0;

  const list = (items: string[]) => (
    <ul>
      {items.map((item) => (
        <li key={item}>{item.replace(/\.?$/, '.')}</li>
      ))}
    </ul>
  );

  return (
    <>
      <dl className="explain">
        <dt>Cause</dt>
        <dd>{proposal.diagnosis}</dd>
        <dt>Why this fix</dt>
        <dd>{proposal.rationale}</dd>
        <dt>
          Confidence {showAgainst(confidence.value, limit)}, {confidence.value >= limit ? 'high' : 'low'} (high from {limit})
        </dt>
        <dd>
          {doubts.length
            ? list(doubts)
            : verdict?.report.tests.length
              ? `Tried on a copy: ${passCount(passed, verdict.report.tests.length)}.`
              : 'There are no checks to try it on.'}
        </dd>
      </dl>
      {proposal.evidence.length || proposal.assumptions.length || proposal.alternatives.length ? (
        <details className="more">
          <summary>Evidence and other options</summary>
          <dl className="explain">
            {proposal.evidence.length ? (
              <>
                <dt>Evidence</dt>
                <dd>
                  <ul className="evidence">
                    {proposal.evidence.map((item, index) => {
                      const [, path, line] = /^(.+?):(\d+)/.exec(item.ref) ?? [];
                      const target = path ?? item.ref;
                      return (
                        <li key={index}>
                          {target in run.files ? (
                            <button type="button" className="link" onClick={() => onOpen(target, Number(line ?? 1))}>
                              {item.ref}
                            </button>
                          ) : (
                            <span>{item.ref}</span>
                          )}
                          {item.text ? <code>{item.text}</code> : null}
                        </li>
                      );
                    })}
                  </ul>
                </dd>
              </>
            ) : null}
            {proposal.assumptions.length ? (
              <>
                <dt>Takes for granted</dt>
                <dd>{list(proposal.assumptions)}</dd>
              </>
            ) : null}
            {proposal.alternatives.length ? (
              <>
                <dt>Other options</dt>
                <dd>
                  <ul>
                    {proposal.alternatives.map((item) => (
                      <li key={item.title}>
                        <strong>{item.title}.</strong> {item.why}
                      </li>
                    ))}
                  </ul>
                </dd>
              </>
            ) : null}
          </dl>
        </details>
      ) : null}
    </>
  );
}
