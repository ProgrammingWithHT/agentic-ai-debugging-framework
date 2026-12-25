/** Turns the state of a run into what lights up in the diagram. */
import type { RunSnapshot } from '@aadf/core';
import type { EdgeId, NodeId } from './layouts';

/** `live`: happening now. `done`: the path that was taken to get here. */
export type Light = 'live' | 'done';

export interface Lights {
  nodes: Partial<Record<NodeId, Light>>;
  edges: Partial<Record<EdgeId, Light>>;
}

export function lights(run: RunSnapshot | null): Lights {
  const nodes: Lights['nodes'] = {};
  const edges: Lights['edges'] = {};
  if (!run || run.phase === 'idle') return { nodes, edges };

  const on = (light: Light, nodeIds: NodeId[], edgeIds: EdgeId[]) => {
    for (const id of nodeIds) nodes[id] = light;
    for (const id of edgeIds) edges[id] = light;
  };
  const { phase, gate, decision, question } = run;

  if (phase === 'investigating' || phase === 'planning' || phase === 'proposing') {
    on('live', ['human', 'core'], ['human-core']);
    return { nodes, edges };
  }

  // The proposal goes to the three estimators and to the person.
  const estimating = phase === 'estimating';
  if (run.confidence || estimating) {
    on('done', ['core'], ['human-core']);
    on(estimating ? 'live' : 'done', ['confidence', 'load', 'risk'], ['core-confidence', 'core-load', 'core-risk', 'core-human']);
  }

  // Risk decides whether a person has to look first.
  if (gate === 'low') on('done', ['tagLow'], ['risk-low', 'low-policy']);
  if (gate === 'waiting') on('live', ['tagHigh', 'verify'], ['risk-high', 'high-verify']);
  if (gate === 'approved') on('done', ['tagHigh', 'verify', 'tagSafe'], ['risk-high', 'high-verify', 'verify-safe', 'safe-policy']);
  if (gate === 'blocked') {
    on('done', ['tagHigh', 'verify'], ['risk-high', 'high-verify']);
    on('live', ['tagUnsafe', 'stop'], ['verify-stop']);
  }

  if (decision?.state) {
    on(phase === 'deciding' ? 'live' : 'done', ['policy'], ['confidence-policy', 'load-policy']);
    const node = `state${decision.state}` as NodeId;
    const working = ['deciding', 'asking', 'executing', 'stopped'].includes(phase);
    on(working ? 'live' : 'done', [node], [`policy-${decision.state}` as EdgeId]);
  } else if (phase === 'deciding') {
    on('live', ['policy'], ['confidence-policy', 'load-policy']);
  }

  // The result and the person's behaviour go back into the framework.
  if (phase === 'review' || phase === 'done') {
    const light: Light = question?.kind === 'review' || phase === 'done' ? 'live' : 'done';
    on(light, ['feedback'], ['state-feedback', 'feedback-frame']);
  }
  if (phase === 'done') on('live', ['telemetry', 'outcomes'], ['state-telemetry', 'telemetry-frame']);
  return { nodes, edges };
}
