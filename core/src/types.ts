/** Shared vocabulary. The names follow the framework diagram. */

export type FileMap = Record<string, string>;
export type Category = 'dependency' | 'syntax' | 'tensor' | 'other';
export type Expertise = 'novice' | 'intermediate' | 'expert';

/** The three study conditions. `adaptive` is the framework in the diagram. */
export type Condition = 'static' | 'rules' | 'adaptive';

/** One changed file. `after: null` deletes it, `before: null` creates it. */
export interface FileEdit {
  path: string;
  before: string | null;
  after: string | null;
}

export interface Evidence {
  /** Where to look, such as `app/settings.py:2`. */
  ref: string;
  text: string;
}

export interface Alternative {
  title: string;
  why: string;
}

/** What the Agentic Debugging Core hands to the framework. */
export interface FixProposal {
  id: string;
  title: string;
  diagnosis: string;
  rationale: string;
  edits: FileEdit[];
  evidence: Evidence[];
  assumptions: string[];
  uncertainty: string;
  alternatives: Alternative[];
  /** 0 to 1: how far independent model paths agree on this fix. */
  modelAgreement: number;
  /** Set only by the seeded-error protocol of the study. */
  seeded?: SeededFault['kind'];
}

/** A deliberately wrong first proposal, used in the study to probe trust. */
export interface SeededFault {
  /** `surface`: import or version fault. `deep`: hidden tensor fault shown with C = 0.85. */
  kind: 'surface' | 'deep';
  title: string;
  diagnosis: string;
  rationale: string;
  edits: { path: string; find: string; replace: string }[];
}

export interface DebugTask {
  id: string;
  title: string;
  category: Category;
  /** Parallel task set for the study (1 to 3). 0 is for the workbench only. */
  set: number;
  issue: string;
  files: FileMap;
  /** Hidden checks. They score the result and are never shown to the agent. */
  acceptance: FileMap;
  seeded?: SeededFault;
}

export interface PyFrame {
  path: string;
  line: number;
  name: string;
  code: string;
}

export interface PyError {
  type: string;
  message: string;
  frames: PyFrame[];
  trace: string;
}

export interface TestRow {
  id: string;
  module: string;
  name: string;
  status: 'pass' | 'fail' | 'error';
  error: PyError | null;
}

export interface SyntaxProblem {
  path: string;
  line: number;
  column: number;
  type: string;
  message: string;
}

export interface CheckReport {
  tests: TestRow[];
  syntax: SyntaxProblem[];
  output: string;
  seconds: number;
}

/** Runs a workspace's checks in isolation. */
export interface Sandbox {
  check(files: FileMap, dirs?: string[]): Promise<CheckReport>;
}
