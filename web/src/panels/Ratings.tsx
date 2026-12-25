import { LIKERT, NASA_TLX, type TlxAnswers } from '@aadf/core';
import { useId, useState } from 'react';

/** One statement, five answers. */
export function Likert({ statement, value, onChange }: { statement: string; value: number | null; onChange(value: number): void }) {
  const name = useId();
  return (
    <fieldset className="likert">
      <legend>{statement}</legend>
      <div>
        {LIKERT.map((label, index) => (
          <label key={label}>
            <input type="radio" name={name} value={index + 1} checked={value === index + 1} onChange={() => onChange(index + 1)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export type OpenTlx = Record<keyof TlxAnswers, number | null>;
export const emptyTlx = (): OpenTlx => ({ mental: null, physical: null, temporal: null, performance: null, effort: null, frustration: null });
export const isTlxComplete = (answers: OpenTlx): answers is TlxAnswers => Object.values(answers).every((value) => value !== null);

/** The six NASA-TLX scales. A scale counts as answered only after it was touched. */
export function TlxForm({ value, onChange }: { value: OpenTlx; onChange(value: OpenTlx): void }) {
  const id = useId();
  return (
    <div className="tlx">
      {NASA_TLX.map((scale) => {
        const current = value[scale.id];
        const answer = (next: number) => onChange({ ...value, [scale.id]: next });
        return (
          <div key={scale.id} className="tlx-scale" data-open={current === null || undefined}>
            <label htmlFor={`${id}-${scale.id}`}>
              {scale.name}
              <span>{scale.question}</span>
            </label>
            <input
              id={`${id}-${scale.id}`}
              type="range"
              min={0}
              max={100}
              step={5}
              value={current ?? 50}
              aria-valuetext={current === null ? 'Not answered yet' : `${current} of 100`}
              onChange={(event) => answer(Number(event.target.value))}
              // Leaving the handle in the middle is an answer too, once it has been clicked.
              onPointerUp={(event) => answer(Number(event.currentTarget.value))}
              onKeyUp={(event) => event.key !== 'Tab' && answer(Number(event.currentTarget.value))}
            />
            <p>
              <span>{scale.low}</span>
              <output>{current ?? 'Not answered'}</output>
              <span>{scale.high}</span>
            </p>
          </div>
        );
      })}
    </div>
  );
}

export function QuickRatings({ onSave }: { onSave(ratings: { trust: number | null; satisfaction: number | null; tlx: TlxAnswers | null }): void }) {
  const [trust, setTrust] = useState<number | null>(null);
  const [satisfaction, setSatisfaction] = useState<number | null>(null);
  const [tlx, setTlx] = useState(emptyTlx);
  const complete = isTlxComplete(tlx);
  const any = trust !== null || satisfaction !== null || complete;
  return (
    <div className="stack">
      <Likert statement="I trust the agent with this kind of task." value={trust} onChange={setTrust} />
      <Likert statement="I am satisfied with how we worked together." value={satisfaction} onChange={setSatisfaction} />
      <details>
        <summary>Workload (NASA-TLX, six scales)</summary>
        <TlxForm value={tlx} onChange={setTlx} />
      </details>
      <button type="button" className="button is-small" disabled={!any} onClick={() => onSave({ trust, satisfaction, tlx: complete ? tlx : null })}>
        Save ratings
      </button>
    </div>
  );
}
