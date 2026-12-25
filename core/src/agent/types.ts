/** Agentic Debugging Core (SWE-Agent): issue investigation, planning and fix proposal. */
import type { Category, CheckReport, FileMap, FixProposal, Sandbox } from '../types';

export type AgentPhase = 'investigating' | 'planning' | 'proposing';

export interface AgentStep {
  phase: AgentPhase;
  text: string;
}

export interface Attempt {
  proposal: FixProposal;
  outcome: 'rejected' | 'blocked' | 'failed' | 'undone';
  note: string;
}

export interface AgentContext {
  title: string;
  issue: string;
  category: Category;
  files: FileMap;
  /** Result of the checks on the code as it is now. */
  checks: CheckReport;
  sandbox: Sandbox;
  /** Earlier proposals in this task and what became of them. */
  attempts: Attempt[];
  step(phase: AgentPhase, text: string): void;
  /** Counted for Contextual Stability. */
  tool(ok: boolean): void;
  signal: AbortSignal;
}

export interface DebuggingAgent {
  readonly id: 'repair' | 'claude';
  readonly name: string;
  /** Returns one fix, or `null` when the agent has nothing (more) to offer. */
  propose(context: AgentContext): Promise<FixProposal | null>;
}

export const sameEdits = (a: FixProposal, b: FixProposal): boolean =>
  JSON.stringify(a.edits.map((e) => [e.path, e.after])) === JSON.stringify(b.edits.map((e) => [e.path, e.after]));
