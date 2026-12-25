import { DEFAULT_CONFIG, STATES, autonomyIndex, decide, type PolicyState } from '@aadf/core';
import { useRef, useState, type PointerEvent } from 'react';

const TONES: Record<PolicyState, string> = { 1: 'green', 2: 'blue', 3: 'purple', 4: 'red' };
const DOES: Record<PolicyState, string> = {
  1: 'The agent applies the fix and reports in one line.',
  2: 'The agent applies the fix within limits, stays quiet, and leaves a summary for later.',
  3: 'The agent waits, gives short reasons, and a person decides.',
  4: 'The agent stops, explains nothing, and the code is locked until an expert decides.',
};
/** One session, from calm to crisis and back. An illustration, not measured data. */
const EXAMPLE = [
  { step: 1, situation: 'A routine import error', c: 0.9, cl: 0.2 },
  { step: 2, situation: 'An unusual syntax problem', c: 0.5, cl: 0.3 },
  { step: 3, situation: 'The user is busy with something else', c: 0.8, cl: 0.85 },
  { step: 4, situation: 'The agent is lost and the user is overloaded', c: 0.35, cl: 0.9 },
  { step: 5, situation: 'Both have recovered', c: 0.85, cl: 0.4 },
];
type Risk = 'low' | 'approved' | 'refused';
const clamp = (value: number) => Math.min(1, Math.max(0, Math.round(value * 100) / 100));

export function Policy() {
  const [c, setC] = useState(0.85);
  const [cl, setCl] = useState(0.4);
  const [risk, setRisk] = useState<Risk>('low');
  const map = useRef<HTMLDivElement>(null);

  const state =
    risk === 'refused'
      ? 'blocked'
      : decide({ c, cl, risk: risk === 'low' ? 'low' : 'high', clearance: risk === 'low' ? 'not-needed' : 'approved' }, DEFAULT_CONFIG).state;
  const tone = state === 'blocked' ? 'red' : TONES[state];

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.type === 'pointerdown') event.currentTarget.setPointerCapture(event.pointerId);
    else if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = map.current!.getBoundingClientRect();
    setC(clamp((event.clientX - box.left) / box.width));
    setCl(clamp(1 - (event.clientY - box.top) / box.height));
  };
  const { threshold: cLimit } = DEFAULT_CONFIG.confidence;
  const { threshold: clLimit } = DEFAULT_CONFIG.cognitiveLoad;
  const area = (id: PolicyState, left: number, right: number, bottom: number, top: number) => (
    <div
      key={id}
      className={`map-area is-${id} tone-${TONES[id]}`}
      data-on={state === id || undefined}
      style={{ left: `${left * 100}%`, width: `${(right - left) * 100}%`, bottom: `${bottom * 100}%`, height: `${(top - bottom) * 100}%` }}
    >
      <strong>State {id}</strong>
      <span>{STATES[id].name}</span>
    </div>
  );

  return (
    <main className="page">
      <header className="page-head">
        <h2>How the policy engine decides</h2>
        <p>Drag the point, or use the sliders. The highlighted field is the state that the agent would be in.</p>
      </header>

      <div className="policy">
        <figure className="map-figure">
          <div className="map-y">Cognitive load (CL)</div>
          <div className="map" ref={map} onPointerDown={drag} onPointerMove={drag}>
            {area(4, 0, cLimit, clLimit, 1)}
            {area(2, cLimit, 1, clLimit, 1)}
            {area(3, 0, cLimit, 0, clLimit)}
            {area(1, cLimit, 1, 0, clLimit)}
            {EXAMPLE.map((step) => (
              <button
                key={step.step}
                type="button"
                className="map-step"
                style={{ left: `${step.c * 100}%`, bottom: `${step.cl * 100}%` }}
                aria-label={`Example step ${step.step}: C ${step.c}, CL ${step.cl}`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => {
                  setC(step.c);
                  setCl(step.cl);
                  setRisk('low');
                }}
              >
                {step.step}
              </button>
            ))}
            <div className="map-point" style={{ left: `${c * 100}%`, bottom: `${cl * 100}%` }} />
            <span className="map-tick is-x" style={{ left: `${cLimit * 100}%` }}>
              {cLimit}
            </span>
            <span className="map-tick is-y" style={{ bottom: `${clLimit * 100}%` }}>
              {clLimit}
            </span>
          </div>
          <figcaption>Confidence (C)</figcaption>
        </figure>

        <div className="stack">
          <div className="field">
            <label htmlFor="policy-c">
              Confidence C <output>{c.toFixed(2)}</output>
            </label>
            <input id="policy-c" type="range" min={0} max={1} step={0.01} value={c} onChange={(event) => setC(Number(event.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="policy-cl">
              Cognitive load CL <output>{cl.toFixed(2)}</output>
            </label>
            <input id="policy-cl" type="range" min={0} max={1} step={0.01} value={cl} onChange={(event) => setCl(Number(event.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="policy-risk">Task risk R</label>
            <select id="policy-risk" value={risk} onChange={(event) => setRisk(event.target.value as Risk)}>
              <option value="low">Low</option>
              <option value="approved">High, and a person approved it as safe</option>
              <option value="refused">High, and nobody approved it</option>
            </select>
          </div>
          <section className={`turn tone-${tone}`} aria-live="polite">
            <h3>{state === 'blocked' ? 'Stop: the change is blocked' : `State ${state}: ${STATES[state].name}`}</h3>
            <p>
              {state === 'blocked'
                ? 'A high-risk change never reaches the policy engine without approval, however high C is.'
                : DOES[state]}
            </p>
            <p className="numbers">
              Autonomy index A = 0.5·C − 0.5·CL = {autonomyIndex(c, cl, DEFAULT_CONFIG.autonomyIndex).toFixed(2)}. Logged for analysis, not used to decide.
            </p>
          </section>
        </div>
      </div>

      <section className="page-part">
        <h3>One session in five steps</h3>
        <p className="hint">An illustration of the rules, not measured data. The numbers 1 to 5 on the map are these steps.</p>
        <div className="scroll">
          <table className="data">
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">Situation</th>
                <th scope="col">C</th>
                <th scope="col">CL</th>
                <th scope="col">State</th>
              </tr>
            </thead>
            <tbody>
              {EXAMPLE.map((step) => {
                const result = decide({ c: step.c, cl: step.cl, risk: 'low', clearance: 'not-needed' }, DEFAULT_CONFIG).state;
                return (
                  <tr key={step.step}>
                    <td>{step.step}</td>
                    <td>{step.situation}</td>
                    <td>{step.c.toFixed(2)}</td>
                    <td>{step.cl.toFixed(2)}</td>
                    <td>
                      {result}, {STATES[result].name}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="page-part">
        <h3>Where the numbers come from</h3>
        <dl className="formulas">
          <div className="tone-blue">
            <dt>C = ⅓·Ac + ⅓·Cs + ⅓·Ma</dt>
            <dd>
              Ac is the agent's logged success rate for this kind of task, and starts at 0.70. Cs drops when earlier attempts failed, the errors changed, or you edited a file the agent had read. Ma is the mean of two votes: how far the model's own paths agree, and the share of failing checks that the fix turns green.
            </dd>
          </div>
          <div className="tone-green">
            <dt>CL = ¼·F + ¼·E + ¼·B + ¼·H</dt>
            <dd>
              F is how often you act per minute, E counts failed checks and overrides, B counts going back, and H is how long you take to answer. Each one is scaled to your experience level, and H to your own pace after three answers.
            </dd>
          </div>
          <div className="tone-amber">
            <dt>R = L × I</dt>
            <dd>
              L grows with the size of the change, with package updates, and when no check can confirm it. I depends on what it touches, from tests (0.2) to stored data (1.0). R is high from 0.30, and always when a change deletes files, runs system commands, or edits the checks.
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
