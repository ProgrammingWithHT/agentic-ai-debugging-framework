/** Data files for analysis in R, SPSS, Excel or Python. */
import { CONDITION_NAMES } from './study';
import type { Dataset } from './outcomes';
import { rawTlx } from './questionnaires';

const cell = (value: unknown): string => {
  const text = value === null || value === undefined || Number.isNaN(value) ? '' : String(value);
  // A leading = + - @ would run as a formula in a spreadsheet. Plain numbers are fine.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d*\.?\d+(e-?\d+)?$/i.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

const csv = (rows: Record<string, unknown>[]): string => {
  if (!rows.length) return '';
  const head = Object.keys(rows[0]!);
  return [head.join(','), ...rows.map((row) => head.map((key) => cell(row[key])).join(','))].join('\r\n') + '\r\n';
};

const round = (value: number, digits = 4): number => Number(value.toFixed(digits));

/** One row per task observation. */
export const observationsCsv = ({ observations }: Dataset): string =>
  csv(
    observations.map((o) => ({
      id: o.id,
      participant: o.participant,
      expertise: o.expertise,
      condition: CONDITION_NAMES[o.condition],
      block: o.block,
      position: o.position,
      task: o.task,
      category: o.category,
      agent: o.agent,
      seeded_fault: o.seeded ? 1 : 0,
      finished_at: o.finishedAt,
      status: o.outcome.status,
      task_accuracy: o.outcome.status === 'solved' ? 1 : 0,
      hidden_checks_passed: o.outcome.hiddenPassed,
      hidden_checks_total: o.outcome.hiddenTotal,
      tct_seconds: round(o.outcome.seconds, 1),
      hif: o.outcome.interventions,
      approvals: o.outcome.actions.approvals,
      rejections: o.outcome.actions.rejections,
      risk_decisions: o.outcome.actions.riskDecisions,
      expert_decisions: o.outcome.actions.expertDecisions,
      manual_edits: o.outcome.actions.edits,
      undos: o.outcome.actions.undos,
      retries: o.outcome.actions.retries,
      stops: o.outcome.actions.stops,
      explanations_opened: o.outcome.explanationsOpened,
      proposals: o.outcome.proposals.length,
      nasa_tlx_raw: round(rawTlx(o.tlx), 2),
      ...Object.fromEntries(Object.entries(o.tlx).map(([key, value]) => [`tlx_${key}`, value])),
    })),
  );

/** One row per proposal, with every estimate behind its decision. */
export const proposalsCsv = ({ observations }: Dataset): string =>
  csv(
    observations.flatMap((o) =>
      o.outcome.proposals.map((p, index) => ({
        observation: o.id,
        participant: o.participant,
        condition: CONDITION_NAMES[o.condition],
        task: o.task,
        proposal: index + 1,
        title: p.title,
        seeded: p.seeded ?? '',
        c: round(p.c),
        ac: round(p.ac),
        cs: round(p.cs),
        ma: round(p.ma),
        cl: round(p.cl),
        f: round(p.f),
        e: round(p.e),
        b: round(p.b),
        h: round(p.h),
        l: round(p.l),
        i: round(p.i),
        r: round(p.r),
        autonomy_index: round(p.a),
        risk: p.risk,
        policy_state: p.state ?? '',
        mode: p.mode,
        accepted: p.accepted ? 1 : 0,
        verified: p.verified ? 1 : 0,
        correct: p.correct === null ? '' : p.correct ? 1 : 0,
        trust_event: p.trust ?? '',
      })),
    ),
  );

/** One row per participant and condition. */
export const ratingsCsv = ({ ratings }: Dataset): string =>
  csv(
    ratings.map((r) => ({
      participant: r.participant,
      condition: CONDITION_NAMES[r.condition],
      uts: round(r.uts, 2),
      uss: round(r.uss, 2),
      ...Object.fromEntries(r.trust.map((value, index) => [`trust_${index + 1}`, value])),
      ...Object.fromEntries(r.satisfaction.map((value, index) => [`satisfaction_${index + 1}`, value])),
      finished_at: r.finishedAt,
    })),
  );
