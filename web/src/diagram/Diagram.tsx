import {
  MEASURES,
  NASA_TLX,
  STATES,
  type Expertise,
  type FrameworkConfig,
  type LoadEstimate,
  type MeasureInfo,
  type PolicyState,
  type RunSnapshot,
} from '@aadf/core';
import {
  Bot,
  ChartNoAxesCombined,
  CircleUserRound,
  Clock,
  Cog,
  Hand,
  MessagesSquare,
  ShieldCheck,
  Smile,
  Star,
  Target,
  TriangleAlert,
  UserRound,
  UserRoundCheck,
  UsersRound,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { arrowHead, layoutFor, linePath, type EdgeId, type Layout, type NodeId } from './layouts';
import { lights, type Lights } from './lit';

export interface DiagramProps {
  run: RunSnapshot | null;
  load: LoadEstimate;
  config: FrameworkConfig;
  expertise: Expertise;
  /** Post-task answers of this session, 0 to 100. */
  trust: number | null;
  outcomes: Partial<Record<MeasureInfo['id'], number>>;
}

const DASHED: EdgeId[] = ['state-feedback', 'feedback-frame', 'state-telemetry', 'telemetry-frame'];
const TONE: Partial<Record<EdgeId, string>> = {
  'risk-low': 'green',
  'low-policy': 'green',
  'verify-safe': 'green',
  'safe-policy': 'green',
  'risk-high': 'red',
  'high-verify': 'red',
  'verify-stop': 'red',
};
const STATE_ICONS: Record<PolicyState, LucideIcon> = { 1: Zap, 2: Cog, 3: MessagesSquare, 4: Hand };
const MEASURE_ICONS: Record<MeasureInfo['id'], LucideIcon> = {
  ta: Target,
  tct: Clock,
  hif: UsersRound,
  uts: Star,
  uss: Smile,
  tlx: ChartNoAxesCombined,
};
const LEVELS: Record<Expertise, string> = { novice: 'Novice', intermediate: 'Intermediate', expert: 'Expert' };

const two = (value: number | null | undefined) => (value === null || value === undefined || Number.isNaN(value) ? '' : value.toFixed(2));

/** A 0 to 1 scale with a mark where the rule changes. */
function Meter({ value, mark, label }: { value: number | null; mark: number; label: string }) {
  return (
    <div className="d-scale">
      <div className="d-meter" role="img" aria-label={value === null ? `${label}: no value yet` : `${label}: ${two(value)}, limit ${mark}`}>
        <i style={{ width: `${(value ?? 0) * 100}%` }} />
        <b style={{ left: `${mark * 100}%` }} />
      </div>
      {value === null ? null : <output className="d-big">{two(value)}</output>}
    </div>
  );
}

function Row({ children, value }: { children: ReactNode; value?: string }) {
  return (
    <li>
      <span>{children}</span>
      {value ? <output>{value}</output> : null}
    </li>
  );
}

export function Diagram({ run, load, config, expertise, trust, outcomes }: DiagramProps) {
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = holder.current!;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const layout = layoutFor(width || 1000);
  const scale = (width || layout.width) / layout.width;
  const lit = lights(run);
  const phase = run?.phase ?? 'idle';

  return (
    <div ref={holder} className={`diagram is-${layout.name}`} style={{ '--u': scale, height: layout.height * scale } as CSSProperties} data-phase={phase}>
      <Lines layout={layout} lit={lit} />
      <Nodes layout={layout} lit={lit} run={run} load={load} config={config} expertise={expertise} trust={trust} outcomes={outcomes} />
    </div>
  );
}

function Lines({ layout, lit }: { layout: Layout; lit: Lights }) {
  const entries = Object.entries(layout.edges) as [EdgeId, NonNullable<Layout['edges'][EdgeId]>][];
  // Lit lines last, so that nothing is drawn over them.
  entries.sort(([a], [b]) => Number(a in lit.edges) - Number(b in lit.edges));
  const [x, y] = layout.octagon;
  const corner = 14;
  const octagon = Array.from({ length: 8 }, (_, i) => {
    const angle = (Math.PI / 4) * i + Math.PI / 8;
    return `${x + corner * 1.15 * Math.cos(angle)},${y + corner * 1.15 * Math.sin(angle)}`;
  }).join(' ');
  return (
    <svg className="d-lines" viewBox={`0 0 ${layout.width} ${layout.height}`} aria-hidden="true">
      {layout.frames.map(([fx, fy, w, h]) => (
        <rect key={`${fx}-${fy}`} className="d-frame" x={fx} y={fy} width={w} height={h} rx="8" />
      ))}
      {entries.map(([id, points]) => {
        const path = linePath(points);
        const light = lit.edges[id];
        return (
          <g key={id} className="d-edge" data-tone={TONE[id]} data-light={light} data-dashed={DASHED.includes(id) || undefined}>
            <path d={path} />
            {layout.plain.includes(id) ? null : <polygon points={arrowHead(points)} />}
            {light === 'live' && !DASHED.includes(id) ? <path className="d-flow" d={path} /> : null}
          </g>
        );
      })}
      <g className="d-octagon" data-light={lit.nodes.stop}>
        <polygon points={octagon} />
        <text x={x} y={y + 2.9}>STOP</text>
      </g>
    </svg>
  );
}

function Nodes({ layout, lit, run, load, config, expertise, trust, outcomes }: { layout: Layout; lit: Lights } & DiagramProps) {
  const node = (id: NodeId, content: ReactNode, extra = '') => {
    const box = layout.nodes[id];
    if (!box) return null;
    const [x, y, w, h] = box;
    const place = Object.fromEntries(
      (['left', 'top', 'width', 'height'] as const).map((key, index) => [key, `calc(${[x, y, w, h][index]}px * var(--u))`]),
    ) as CSSProperties;
    return (
      <div className={`d-node d-${id} ${extra}`} style={place} data-light={lit.nodes[id]}>
        {content}
      </div>
    );
  };

  const c = run?.confidence ?? null;
  const r = run?.risk ?? null;
  const decision = run?.decision ?? null;
  const phase = run?.phase ?? 'idle';
  const verify = { idle: '', low: '', waiting: 'Waiting for you', approved: 'Approved', blocked: 'Not approved' }[run?.gate ?? 'idle'];

  return (
    <div role="group" aria-label="The framework, live">
      {node('side', <strong>AGENTIC AI DEBUGGING FRAMEWORK</strong>)}
      {node(
        'core',
        <>
          <p>
            <strong>Agentic Debugging Core (SWE-Agent)</strong>
            <span>
              <em data-now={phase === 'investigating' || undefined}>Issue Investigation</em>, <em data-now={phase === 'planning' || undefined}>Planning</em> &amp;{' '}
              <em data-now={phase === 'proposing' || undefined}>Fix Proposal</em>
            </span>
          </p>
          <Bot aria-hidden />
        </>,
      )}
      {node(
        'human',
        <>
          <CircleUserRound aria-hidden className="d-face" />
          <div>
            <strong>HUMAN USER (H)</strong>
            <ul>
              <Row value={LEVELS[expertise]}>Expertise Level</Row>
              <Row value={two(load.value)}>Cognitive Load (CL) - feedback</Row>
              <Row value={trust === null ? '' : `${Math.round(trust)} / 100`}>Trust Perception (optional, post-task evaluation)</Row>
            </ul>
          </div>
        </>,
      )}
      {node('title', <strong>PROPOSED HUMAN–AGENT CONTROL ALLOCATION FRAMEWORK</strong>)}

      {node(
        'confidence',
        <>
          <header>
            <ShieldCheck aria-hidden />
            <strong>Confidence Estimator (C)</strong>
          </header>
          <Meter value={c?.value ?? null} mark={config.confidence.threshold} label="Confidence" />
          <ul>
            <Row value={two(c?.ac)}>Historical Accuracy (Ac)</Row>
            <Row value={two(c?.cs)}>Contextual Stability (Cs)</Row>
            <Row value={two(c?.ma)}>Model/Checker Agreement (Ma)</Row>
          </ul>
        </>,
      )}
      {node(
        'load',
        <>
          <header>
            <UserRound aria-hidden />
            <strong>Cognitive Load Estimator (CL)</strong>
          </header>
          <Meter value={load.value} mark={config.cognitiveLoad.threshold} label="Cognitive load" />
          <ul>
            <li className="d-telemetry-row">
              <span>
                Behavioral Telemetry <span className="d-together">(F, E, B, H)</span>
              </span>
              <span className="d-signals">
                {(
                  [
                    ['F', load.f, 'Interaction frequency'],
                    ['E', load.e, 'Errors and overrides'],
                    ['B', load.b, 'Backtracking'],
                    ['H', load.h, 'Hesitation'],
                  ] as const
                ).map(([letter, value, name]) => (
                  <i key={letter} title={`${name}: ${two(value)}`} aria-label={`${name}: ${two(value)}`} role="img">
                    <b style={{ height: `${Math.max(4, value * 100)}%` }} />
                    <span>{letter}</span>
                  </i>
                ))}
              </span>
            </li>
            <Row value={outcomes.tlx === undefined ? '' : outcomes.tlx.toFixed(0)}>
              Post-task NASA-TLX <small>(for evaluation only)</small>
            </Row>
          </ul>
          <footer>
            Telemetry = proposed workload proxy
            <br />
            NASA-TLX = post-task feedback
          </footer>
        </>,
      )}
      {node(
        'risk',
        <>
          <header>
            <TriangleAlert aria-hidden />
            <strong>Task Risk Estimator (R)</strong>
          </header>
          <Meter value={r?.value ?? null} mark={config.risk.threshold} label="Risk" />
          <ul>
            <Row value={two(r?.likelihood)}>Likelihood (L)</Row>
            <Row value={two(r?.impact)}>Impact (I)</Row>
          </ul>
        </>,
      )}

      {node('tagHigh', 'If R is High', 'd-tag')}
      {node('tagLow', 'If R is Low', 'd-tag')}
      {node('tagSafe', <>If Approved (Safe)</>, 'd-tag')}
      {node(
        'tagUnsafe',
        <span>
          <span className="d-together">If Unresolved /</span> Unsafe
        </span>,
      )}
      {node(
        'verify',
        <>
          <UserRoundCheck aria-hidden />
          <p>
            <strong>Human Verification</strong>
            <span>{verify || '(Review & Escalate Risk)'}</span>
          </p>
        </>,
      )}
      {node(
        'stop',
        <>
          <strong>Stop / Escalation</strong>
          <span>High Risk Task – Block Unsafe Action</span>
        </>,
      )}
      {node(
        'policy',
        <>
          <p>
            <Cog aria-hidden />
            <strong>Policy Engine</strong>
          </p>
          <span>{decision ? decision.rule : 'Risk-aware decision rules / guardrails'}</span>
        </>,
      )}

      {([1, 2, 3, 4] as const).map((state) => {
        const Icon = STATE_ICONS[state];
        const info = STATES[state];
        const other = decision?.state && decision.state !== state;
        return (
          <div key={state} className="d-contents">
            {node(
              `state${state}`,
              <>
                <Icon aria-hidden />
                <strong>State {state}</strong>
                <span>({info.when})</span>
                <strong>{info.name}</strong>
                <span>({info.short})</span>
              </>,
              `d-state ${other ? 'is-other' : ''}`,
            )}
          </div>
        );
      })}

      {node('feedback', 'Dynamic Feedback Loop', 'd-label')}
      {node(
        'telemetry',
        <span>
          Telemetry &amp; <span className="d-together">post-task data</span>
        </span>,
        'd-label',
      )}

      {node(
        'outcomes',
        <>
          <strong>
            <ChartNoAxesCombined aria-hidden /> Evaluation Outcomes
          </strong>
          <ol>
            {MEASURES.map((measure, index) => {
              const Icon = MEASURE_ICONS[measure.id];
              const value = outcomes[measure.id];
              return (
                <li key={measure.id}>
                  <Icon aria-hidden />
                  <span>
                    <b>{index + 1}.</b> {measure.id === 'tlx' ? measure.name : `${measure.name} (${measure.short})`}
                    {value === undefined ? null : (
                      <output>
                        {value.toFixed(measure.digits)} <small>{measure.unit}</small>
                      </output>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </>,
      )}
      <span className="sr-only">NASA-TLX scales: {NASA_TLX.map((scale) => scale.name).join(', ')}</span>
    </div>
  );
}
