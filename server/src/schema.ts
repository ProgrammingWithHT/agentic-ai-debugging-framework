/** What the server accepts. Everything from a browser is checked before it is stored or sent on. */
import { z } from 'zod';

const id = z.string().regex(/^[\w-]{3,80}$/);
const participant = z.number().int().min(1).max(999);
const condition = z.enum(['static', 'rules', 'adaptive']);
const count = z.number().int().min(0).max(10_000);
const share = z.number().min(-1).max(1);
const scale = z.number().min(0).max(100);
const when = z.string().max(40);

const proposal = z.object({
  title: z.string().max(200),
  seeded: z.enum(['surface', 'deep']).nullable(),
  ...Object.fromEntries((['c', 'ac', 'cs', 'ma', 'cl', 'f', 'e', 'b', 'h', 'l', 'i', 'r', 'a'] as const).map((key) => [key, share])),
  risk: z.enum(['low', 'high']),
  state: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).nullable(),
  mode: z.enum(['full', 'controlled', 'ask', 'stop', 'blocked']),
  accepted: z.boolean(),
  verified: z.boolean(),
  correct: z.boolean().nullable(),
  trust: z.enum(['true-compliance', 'true-verification', 'automation-bias', 'automation-skepticism', 'missed-error', 'unchecked']).nullable(),
});

export const observation = z.object({
  id,
  participant,
  expertise: z.enum(['novice', 'intermediate', 'expert']),
  condition,
  block: z.number().int().min(1).max(3),
  position: z.number().int().min(1).max(3),
  task: id,
  category: z.enum(['dependency', 'syntax', 'tensor', 'other']),
  agent: z.enum(['repair', 'claude']),
  seeded: z.boolean(),
  finishedAt: when,
  outcome: z.object({
    status: z.enum(['solved', 'unsolved', 'escalated']),
    hiddenPassed: count,
    hiddenTotal: count,
    seconds: z.number().min(0).max(86_400),
    actions: z.object(
      Object.fromEntries(
        (['approvals', 'rejections', 'riskDecisions', 'expertDecisions', 'edits', 'undos', 'retries', 'stops'] as const).map((key) => [key, count]),
      ),
    ),
    interventions: count,
    explanationsOpened: count,
    proposals: z.array(proposal).max(50),
    synthetic: z.boolean(),
  }),
  tlx: z.object({ mental: scale, physical: scale, temporal: scale, performance: scale, effort: scale, frustration: scale }),
  audit: z
    .array(z.object({ seq: count, t: z.number().min(0), type: z.string().max(40), data: z.record(z.string(), z.unknown()) }))
    .max(2000),
});

const answers = z.array(z.number().int().min(1).max(5)).min(1).max(20);
export const rating = z.object({ id, participant, condition, trust: answers, satisfaction: answers, uts: scale, uss: scale, finishedAt: when });

/** One turn of the agent. Content blocks travel unchanged, because Claude checks them. */
export const turn = z.object({
  tools: z.boolean(),
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.union([z.string().min(1), z.array(z.looseObject({ type: z.string() })).min(1)]) }))
    .min(1)
    .max(40)
    .refine((messages) => messages[0]?.role === 'user' && messages.at(-1)?.role === 'user', 'The first and last message must come from the user'),
});
