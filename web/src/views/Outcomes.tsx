import {
  CONDITIONS,
  CONDITION_DETAILS,
  CONDITION_NAMES,
  MEASURES,
  TRUST_LABELS,
  observationsCsv,
  proposalsCsv,
  ratingsCsv,
  summarise,
  supporting,
  type Condition,
  type Dataset,
  type MeasureInfo,
  type TrustLabel,
} from '@aadf/core';
import { Download, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { saveFile } from '../host/save';
import { ServerStore, type DataStore } from '../host/store';

/** Round numbers for an axis from 0 to at least `top`. */
function ticks(top: number): number[] {
  const rough = (top || 1) / 4;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * size).find((value) => value >= rough)!;
  return Array.from({ length: Math.ceil((top || 1) / step - 1e-9) + 1 }, (_, index) => Number((index * step).toPrecision(6)));
}

const number = (value: number, digits: number) => (Number.isNaN(value) ? '–' : value.toFixed(digits));

function Measure({ data, measure }: { data: Dataset; measure: MeasureInfo }) {
  const rows = CONDITIONS.map((condition) => ({ condition, ...summarise(data, condition, measure.id) }));
  const highest = Math.max(0, ...rows.flatMap((row) => [...row.values.map((v) => v.value), Number.isNaN(row.sd) ? 0 : row.mean + row.sd]));
  const scale = ticks(measure.max ?? highest);
  const top = scale.at(-1)!;
  const at = (value: number) => `${Math.min(100, Math.max(0, (value / top) * 100))}%`;
  // Small numbers need more digits, or they would all read 0.0.
  const digits = !measure.max && highest > 0 && highest < 1 ? 2 : measure.digits;
  return (
    <figure className="measure">
      <figcaption>
        <h3>{measure.name}</h3>
        <span>
          {measure.unit === '%' ? '% of tasks solved' : measure.unit}, {measure.better} is better
        </span>
      </figcaption>
      {rows.map((row) => (
        <div key={row.condition} className="measure-row" data-condition={row.condition}>
          <span className="measure-name">{CONDITION_NAMES[row.condition]}</span>
          <div className="measure-track">
            {scale.map((tick) => (
              <i key={tick} className="measure-grid" style={{ left: at(tick) }} />
            ))}
            {row.n > 1 ? <i className="measure-sd" style={{ left: at(row.mean - row.sd), right: `calc(100% - ${at(row.mean + row.sd)})` }} /> : null}
            {row.values.map((value) => (
              <button
                key={value.participant}
                type="button"
                className="measure-dot"
                style={{ left: at(value.value) }}
                aria-label={`Participant ${value.participant}: ${number(value.value, digits)} ${measure.unit}`}
              >
                <span className="tip" role="tooltip">
                  <strong>
                    {number(value.value, digits)} {measure.unit}
                  </strong>
                  Participant {value.participant}
                </span>
              </button>
            ))}
            {row.n ? <b className="measure-mean" style={{ left: at(row.mean) }} /> : null}
          </div>
          <span className="measure-value">
            {row.n ? (
              <>
                <strong>{number(row.mean, digits)}</strong>
                {Number.isNaN(row.sd) ? '' : ` ± ${number(row.sd, digits)}`}
              </>
            ) : (
              'No data'
            )}
          </span>
        </div>
      ))}
      <div className="measure-row is-axis" aria-hidden="true">
        <span />
        <div className="measure-track">
          {scale.map((tick) => (
            <span key={tick} style={{ left: at(tick) }}>
              {tick}
            </span>
          ))}
        </div>
        <span />
      </div>
    </figure>
  );
}

const isDataset = (value: unknown): value is Dataset => {
  const { observations, ratings } = (value ?? {}) as Partial<Dataset>;
  return (
    Array.isArray(observations) &&
    Array.isArray(ratings) &&
    observations.every((o) => typeof o?.id === 'string' && CONDITIONS.includes(o.condition) && Array.isArray(o.outcome?.proposals) && !!o.tlx) &&
    ratings.every((r) => typeof r?.id === 'string' && CONDITIONS.includes(r.condition) && Array.isArray(r.trust))
  );
};

export function Outcomes({ store }: { store: DataStore | null }) {
  const [data, setData] = useState<Dataset | null>(null);
  const [message, setMessage] = useState('');
  const [locked, setLocked] = useState<'no' | 'ask' | 'wrong'>('no');
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    try {
      setData(await store.load());
      setLocked('no');
      setMessage('');
    } catch (error) {
      if ((error as { status?: number }).status === 401) setLocked(store instanceof ServerStore && store.key ? 'wrong' : 'ask');
      else setMessage(error instanceof Error ? error.message : 'The results could not be loaded. Try again.');
    }
  }, [store]);
  useEffect(() => void load(), [load]);

  if (locked !== 'no' && store instanceof ServerStore) {
    return (
      <main className="page">
        <form
          className="gate"
          onSubmit={(event) => {
            event.preventDefault();
            store.key = String(new FormData(event.currentTarget).get('key') ?? '');
            void load();
          }}
        >
          <h2>Results are for the researcher</h2>
          <p>
            Enter the key that is set as <code>RESEARCHER_KEY</code> on your server.
          </p>
          <div className="field">
            <label htmlFor="key">Researcher key</label>
            <input id="key" name="key" type="password" autoComplete="off" required />
          </div>
          {locked === 'wrong' ? (
            <p className="warn" role="alert">
              That key does not match.
            </p>
          ) : null}
          <button type="submit" className="button is-main">
            Show results
          </button>
        </form>
      </main>
    );
  }
  if (!data) return <main className="page">{message ? <p className="warn">{message}</p> : <p className="hint">Loading the results.</p>}</main>;

  const people = new Set(data.observations.map((o) => o.participant)).size;
  const save = async (name: string, text: string, type?: string) =>
    setMessage((await saveFile(name, text, type)) ? '' : 'This page may not save files here.');

  const add = async (file: File | undefined) => {
    if (!file) return;
    try {
      const value: unknown = JSON.parse(await file.text());
      if (!isDataset(value)) throw new Error();
      for (const observation of value.observations) await store!.addObservation(observation);
      for (const rating of value.ratings) await store!.addRating(rating);
      await load();
      setMessage(`Added ${value.observations.length} observations from ${file.name}.`);
    } catch {
      setMessage(`${file.name} could not be added. Choose a results.json file that was downloaded from this app.`);
    }
  };
  const addButton = (
    <label className="button is-small file-button">
      <Upload aria-hidden /> Add a results file
      <input type="file" accept="application/json,.json" onChange={(event) => void add(event.target.files?.[0]).then(() => (event.target.value = ''))} />
    </label>
  );

  if (!data.observations.length) {
    return (
      <main className="page">
        <header className="page-head">
          <h2>No results yet</h2>
          <p>
            This page fills up as people take part in the study. It compares the three conditions on the six outcomes of the framework, and shows only what was measured. Runs in the workbench do not count.
          </p>
        </header>
        <div className="row">
          <a className="button is-main" href="#study">
            Set up a study session
          </a>
          {addButton}
        </div>
        {message ? <p role="status">{message}</p> : null}
      </main>
    );
  }

  const labels = Object.keys(TRUST_LABELS) as TrustLabel[];
  const trust = (condition: Condition, label: TrustLabel) =>
    data.observations.filter((o) => o.condition === condition).flatMap((o) => o.outcome.proposals).filter((p) => p.trust === label).length;

  return (
    <main className="page">
      <header className="page-head">
        <h2>
          {data.observations.length} task {data.observations.length === 1 ? 'observation' : 'observations'} from {people} {people === 1 ? 'participant' : 'participants'}
        </h2>
        <p>
          Each dot is one participant, averaged over their tasks. The dark mark is the mean and the band is one standard deviation either side. Results are kept {store!.place}.
        </p>
      </header>
      <div className="row">
        <button type="button" className="button is-small" onClick={() => void save('observations.csv', observationsCsv(data))}>
          <Download aria-hidden /> Observations
        </button>
        <button type="button" className="button is-small" onClick={() => void save('proposals.csv', proposalsCsv(data))}>
          <Download aria-hidden /> Proposals
        </button>
        <button type="button" className="button is-small" onClick={() => void save('ratings.csv', ratingsCsv(data))}>
          <Download aria-hidden /> Ratings
        </button>
        <button type="button" className="button is-small" onClick={() => void save('results.json', JSON.stringify(data), 'application/json')}>
          <Download aria-hidden /> Everything with logs
        </button>
        {addButton}
      </div>
      {message ? <p role="status">{message}</p> : null}

      <div className="measures">
        {MEASURES.map((measure) => (
          <Measure key={measure.id} data={data} measure={measure} />
        ))}
      </div>

      <section className="page-part">
        <h3>The same numbers as a table</h3>
        <div className="scroll">
          <table className="data">
            <thead>
              <tr>
                <th scope="col">Outcome</th>
                {CONDITIONS.map((condition) => (
                  <th key={condition} scope="col">
                    {CONDITION_NAMES[condition]}
                    <small>{CONDITION_DETAILS[condition]}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MEASURES.map((measure) => (
                <tr key={measure.id}>
                  <th scope="row">
                    {measure.short} ({measure.unit})
                  </th>
                  {CONDITIONS.map((condition) => {
                    const { n, mean, sd } = summarise(data, condition, measure.id);
                    return (
                      <td key={condition}>
                        {n ? `${number(mean, measure.id === 'tct' ? 2 : 1)}${Number.isNaN(sd) ? '' : ` ± ${number(sd, measure.id === 'tct' ? 2 : 1)}`}` : '–'} <small>n = {n}</small>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Mean ± sample standard deviation over participants. With a sample this small, read the numbers as a description, not as proof of a difference.</p>
      </section>

      <section className="page-part">
        <h3>Trust calibration</h3>
        <p className="hint">What people did with each proposal, set against the agent's confidence and whether the fix was right.</p>
        <div className="scroll">
          <table className="data">
            <thead>
              <tr>
                <th scope="col">Behaviour</th>
                {CONDITIONS.map((condition) => (
                  <th key={condition} scope="col">
                    {CONDITION_NAMES[condition]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((label) => (
                <tr key={label}>
                  <th scope="row">
                    {TRUST_LABELS[label].name} <small>{TRUST_LABELS[label].calibrated ? 'calibrated' : 'not calibrated'}</small>
                  </th>
                  {CONDITIONS.map((condition) => (
                    <td key={condition}>{trust(condition, label)}</td>
                  ))}
                </tr>
              ))}
              <tr>
                <th scope="row">Trust Calibration Index</th>
                {CONDITIONS.map((condition) => (
                  <td key={condition}>
                    <strong>{number(supporting(data, condition).tci, 2)}</strong>
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">Mean Autonomy Index A</th>
                {CONDITIONS.map((condition) => (
                  <td key={condition}>{number(supporting(data, condition).autonomy, 2)}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Mean CL at the decision</th>
                {CONDITIONS.map((condition) => (
                  <td key={condition}>{number(supporting(data, condition).cl, 2)}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="page-part">
        {confirming ? (
          <div className="turn tone-red">
            <h3>Delete all results?</h3>
            <p>This removes every observation and rating {store!.place}. It cannot be undone. Download “Everything with logs” first if you may need them.</p>
            <div className="row">
              <button
                type="button"
                className="button is-main"
                onClick={() =>
                  void store!
                    .clear()
                    .then(load)
                    .catch((error: Error) => setMessage(error.message))
                    .finally(() => setConfirming(false))
                }
              >
                Delete {data.observations.length} observations
              </button>
              <button type="button" className="button" onClick={() => setConfirming(false)}>
                Keep them
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="button is-small" onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden /> Delete all results
          </button>
        )}
      </section>
    </main>
  );
}
