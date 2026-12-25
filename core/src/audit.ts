/** Append-only record of a run. One line per event, so a run can be replayed and analysed. */
export type AuditType =
  | 'task.started'
  | 'agent.step'
  | 'proposal'
  | 'estimates'
  | 'risk.verification'
  | 'policy.decision'
  | 'fix.verification'
  | 'execution'
  | 'explanation.shown'
  | 'human.action'
  | 'escalation'
  | 'feedback'
  | 'task.finished';

export interface AuditEntry {
  seq: number;
  /** Milliseconds since the task started. */
  t: number;
  type: AuditType;
  data: Record<string, unknown>;
}

export class AuditLog {
  readonly entries: AuditEntry[] = [];
  #start: number;

  constructor(private readonly clock: () => number) {
    this.#start = clock();
  }

  add(type: AuditType, data: Record<string, unknown> = {}): void {
    this.entries.push({ seq: this.entries.length + 1, t: Math.round(this.clock() - this.#start), type, data });
  }

  count(type: AuditType, match: Record<string, unknown> = {}): number {
    return this.entries.filter(
      (entry) => entry.type === type && Object.entries(match).every(([key, value]) => entry.data[key] === value),
    ).length;
  }

  toJsonl(): string {
    return this.entries.map((entry) => JSON.stringify(entry)).join('\n');
  }
}
