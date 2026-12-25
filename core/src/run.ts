/**
 * One debugging task from report to result, wired exactly as in the diagram:
 *
 *   Human User -> Agentic Debugging Core -> C, CL and R
 *   R high -> Human Verification -> approved: Policy Engine | unresolved, unsafe: Stop
 *   R low  -> Policy Engine
 *   C, CL  -> Policy Engine -> State 1, 2, 3 or 4
 *   result, telemetry and post-task data -> back into the estimators
 *
 * The class knows nothing about the screen. It publishes a snapshot after every
 * change and waits for answers, so the same code runs in the app and in the tests.
 */
import type { AgentPhase, AgentStep, Attempt, DebuggingAgent } from './agent/types';
import { AuditLog } from './audit';
import { SEEDED_DEEP_CONFIDENCE, type FrameworkConfig } from './config';
import type { CognitiveLoadMonitor, LoadEstimate } from './estimators/cognitiveLoad';
import { estimateConfidence, type AgentHistory, type ConfidenceEstimate } from './estimators/confidence';
import { estimateRisk, type RiskEstimate } from './estimators/taskRisk';
import { classifyTrust, type TrustLabel } from './evaluation/trust';
import { execute, type ExecutionResult } from './execution';
import { control, hasRiskGate, type ControlDecision } from './policy/conditions';
import { autonomyIndex, type RiskClearance } from './policy/engine';
import type { CheckReport, Condition, DebugTask, FileMap, FixProposal, Sandbox } from './types';
import { signature, tryOnCopy, type CheckerVerdict } from './verification';
import { applyEdits, Workspace } from './workspace';

export type Phase =
  | 'idle'
  | AgentPhase
  | 'estimating'
  | 'risk-gate'
  | 'deciding'
  | 'asking'
  | 'executing'
  | 'stopped'
  | 'review'
  | 'done';

export type StopReason = 'unsafe' | 'unresolved' | 'state-4';
export type ReviewReason = 'fixed' | 'no-proposal' | 'gave-up' | 'taken-over' | 'agent-error';

export type Question =
  /** Human Verification of a high-risk change: is it safe to do this at all? */
  | { kind: 'risk' }
  /** State 3: is this the right fix? `too-large` comes from the limits of State 2. */
  | { kind: 'fix'; because: 'policy' | 'too-large' }
  /** Stop / Escalation: what should happen now? */
  | { kind: 'expert'; because: StopReason }
  /** The person has the code: finish, change something, or ask the agent again. */
  | { kind: 'review'; because: ReviewReason };

export interface Answers {
  risk: 'safe' | 'unsafe' | 'unsure';
  fix: 'approve' | 'reject' | 'take-over';
  expert: 'release' | 'take-over' | 'close';
  review: 'finish' | 'retry';
}

export type Gate = 'idle' | 'low' | 'waiting' | 'approved' | 'blocked';

/** Everything a person did by hand. Their sum is the Human Intervention Frequency. */
export interface HumanActions {
  approvals: number;
  rejections: number;
  riskDecisions: number;
  expertDecisions: number;
  edits: number;
  undos: number;
  retries: number;
  stops: number;
}

/** One proposal with the numbers behind its decision, for the dataset. */
export interface ProposalRecord {
  title: string;
  seeded: FixProposal['seeded'] | null;
  c: number;
  ac: number;
  cs: number;
  ma: number;
  cl: number;
  f: number;
  e: number;
  b: number;
  h: number;
  l: number;
  i: number;
  r: number;
  a: number;
  risk: 'low' | 'high';
  state: ControlDecision['state'];
  mode: ControlDecision['mode'] | 'blocked';
  accepted: boolean;
  verified: boolean;
  correct: boolean | null;
  trust: TrustLabel | null;
}

export interface RunOutcome {
  status: 'solved' | 'unsolved' | 'escalated';
  /** Share of the hidden checks that pass. Task Accuracy counts `solved`. */
  hiddenPassed: number;
  hiddenTotal: number;
  /** Task Completion Time. */
  seconds: number;
  actions: HumanActions;
  /** Human Intervention Frequency. */
  interventions: number;
  explanationsOpened: number;
  proposals: ProposalRecord[];
  /** The telemetry was simulated at some point, so this run is not data. */
  synthetic: boolean;
}

export interface RunSnapshot {
  phase: Phase;
  steps: AgentStep[];
  files: FileMap;
  checks: CheckReport | null;
  /** The checks are running on the user's files right now. */
  checking: boolean;
  proposal: FixProposal | null;
  verdict: CheckerVerdict | null;
  confidence: ConfidenceEstimate | null;
  risk: RiskEstimate | null;
  /** CL at the moment of the decision. The live value comes from the monitor. */
  load: LoadEstimate | null;
  gate: Gate;
  decision: ControlDecision | null;
  execution: ExecutionResult | null;
  question: Question | null;
  /** State 4 and blocked changes lock the code until an expert has decided. */
  locked: boolean;
  canUndo: boolean;
  error: string | null;
  outcome: RunOutcome | null;
}

export interface RunOptions {
  task: DebugTask;
  agent: DebuggingAgent;
  sandbox: Sandbox;
  config: FrameworkConfig;
  condition: Condition;
  load: CognitiveLoadMonitor;
  history: AgentHistory;
  /** Study only: start with the task's deliberately wrong proposal. */
  seeded?: boolean;
  /** Milliseconds. Must be the clock that the load monitor uses. */
  clock?: () => number;
  /** Pause between stages, so that a person can follow the diagram. */
  pace?: number;
}

const NO_ACTIONS: HumanActions = {
  approvals: 0,
  rejections: 0,
  riskDecisions: 0,
  expertDecisions: 0,
  edits: 0,
  undos: 0,
  retries: 0,
  stops: 0,
};

type Turn = { next: 'review'; because: ReviewReason } | { next: 'close' };

export class DebugRun {
  readonly audit: AuditLog;
  #workspace: Workspace;
  #snapshot: RunSnapshot;
  #listeners = new Set<() => void>();
  #resolve: ((answer: { value: string; note: string }) => void) | null = null;
  #abort = new AbortController();
  #actions = { ...NO_ACTIONS };
  #explanations = 0;
  #attempts: Attempt[] = [];
  /** The agent's change that is in the user's files now, if any. */
  #applied: FixProposal | null = null;
  #records: { record: ProposalRecord; before: FileMap; proposal: FixProposal }[] = [];
  #baseline: CheckReport | null = null;
  #limit: number;
  #readAt = 0;
  #synthetic = false;
  #seedUsed = false;
  #clock: () => number;

  constructor(readonly options: RunOptions) {
    this.#clock = options.clock ?? (() => performance.now());
    this.#limit = options.config.maxAttempts;
    this.#workspace = new Workspace(options.task.files);
    this.audit = new AuditLog(this.#clock);
    this.#snapshot = {
      phase: 'idle',
      steps: [],
      files: this.#workspace.files,
      checks: null,
      checking: false,
      proposal: null,
      verdict: null,
      confidence: null,
      risk: null,
      load: null,
      gate: 'idle',
      decision: null,
      execution: null,
      question: null,
      locked: false,
      canUndo: false,
      error: null,
      outcome: null,
    };
  }

  // -- for the screen -------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = (): RunSnapshot => this.#snapshot;

  /** Answers the open question. Ignored when that question is no longer open. */
  answer<K extends keyof Answers>(kind: K, value: Answers[K], note = ''): void {
    if (this.#snapshot.question?.kind !== kind) return;
    const resolve = this.#resolve;
    this.#resolve = null;
    resolve?.({ value, note });
  }

  /** The person changes a file. Possible only while they have the code. */
  editFile(path: string, content: string): void {
    if (this.#snapshot.question?.kind !== 'review') return;
    if ((this.#workspace.files[path] ?? null) === content) return;
    this.#workspace.write(path, content, 'human');
    this.#actions.edits++;
    this.#markLast({ accepted: false });
    this.options.load.record('action', this.#clock());
    this.audit.add('human.action', { action: 'edit', path });
    this.#set({ files: this.#workspace.files, canUndo: true });
  }

  /** Takes back the last change, whoever made it. */
  async undo(): Promise<void> {
    if (this.#snapshot.question?.kind !== 'review' || !this.#takeBack('The user undid it')) return;
    const now = this.#clock();
    this.options.load.record('backtrack', now);
    this.options.load.record('override', now);
    this.#actions.undos++;
    this.#markLast({ accepted: false });
    this.audit.add('human.action', { action: 'undo' });
    this.#set({ files: this.#workspace.files, canUndo: this.#workspace.canUndo });
    await this.runChecks(false);
  }

  /** Runs the visible checks on the code as it is now. */
  async runChecks(byHand = true): Promise<void> {
    if (this.#snapshot.checking) return;
    this.#set({ checking: true });
    const report = await this.options.sandbox.check(this.#workspace.files);
    if (byHand) {
      const failed = report.tests.some((row) => row.status !== 'pass');
      this.options.load.record(failed ? 'error' : 'action', this.#clock());
      this.#markLast({ verified: true });
      this.audit.add('human.action', { action: 'run checks', failed });
    }
    this.#set({ checks: report, checking: false });
  }

  /** The person looked at the change itself. Counts as checking it, not as an intervention. */
  inspect(): void {
    this.#markLast({ verified: true });
    this.audit.add('human.action', { action: 'inspect change' });
  }

  /** The person asked for an explanation that was not shown on its own. */
  openExplanation(): void {
    this.#explanations++;
    this.#markLast({ verified: true });
    this.audit.add('explanation.shown', { asked: true });
  }

  /** Goes on with another agent, for example when the first one cannot be reached. */
  switchAgent(agent: DebuggingAgent): void {
    this.options.agent = agent;
    this.audit.add('human.action', { action: 'switch agent', agent: agent.id });
    this.answer('review', 'retry');
  }

  /** Stops the agent and hands the code to the person. */
  stop(): void {
    if (!['investigating', 'planning', 'proposing', 'estimating', 'deciding'].includes(this.#snapshot.phase)) return;
    this.#actions.stops++;
    this.options.load.record('override', this.#clock());
    this.audit.add('human.action', { action: 'stop agent' });
    this.#abort.abort();
  }

  // -- the run --------------------------------------------------------------

  async start(): Promise<RunOutcome> {
    const { task, agent, condition, sandbox } = this.options;
    const began = this.#clock();
    this.audit.add('task.started', { task: task.id, category: task.category, condition, agent: agent.id, seeded: !!this.options.seeded });
    this.#set({ phase: 'investigating' });
    const checks = await sandbox.check(this.#workspace.files);
    this.#baseline = checks;
    this.#set({ checks });

    for (;;) {
      const turn = await this.#agentTurn();
      if (turn.next === 'close') return this.#finish(began, true);
      this.#set({ phase: 'review' });
      const { value } = await this.#ask({ kind: 'review', because: turn.because });
      if (value === 'finish') return this.#finish(began, false);

      this.#actions.retries++;
      this.audit.add('human.action', { action: 'ask agent again' });
      // "Try again" right after a fix means that this fix was not good enough. Once the
      // person has changed something by hand, their version stays.
      if (this.#applied && this.#workspace.lastAuthor === 'agent') {
        this.#takeBack('The user asked for another fix');
        this.options.load.record('override', this.#clock());
        this.#markLast({ accepted: false });
      }
      this.#limit = Math.max(this.#limit, this.#attempts.length + 1);
      this.#set({ files: this.#workspace.files, canUndo: this.#workspace.canUndo });
      await this.runChecks(false);
    }
  }

  async #agentTurn(): Promise<Turn> {
    this.#abort = new AbortController();
    while (this.#attempts.length < this.#limit) {
      let proposal: FixProposal | null;
      try {
        proposal = await this.#propose();
      } catch (error) {
        if (this.#abort.signal.aborted) return this.#handOver('taken-over');
        this.#set({ error: error instanceof Error ? error.message : String(error) });
        this.audit.add('agent.step', { failed: this.#snapshot.error });
        return this.#handOver('agent-error');
      }
      if (!proposal) return this.#handOver('no-proposal');

      const result = await this.#allocate(proposal);
      if (result === 'again') continue;
      return result;
    }
    return this.#handOver('gave-up');
  }

  /** Issue investigation, planning and fix proposal. */
  async #propose(): Promise<FixProposal | null> {
    const { agent, sandbox, task, seeded } = this.options;
    this.#set({
      phase: 'investigating',
      proposal: null,
      verdict: null,
      confidence: null,
      risk: null,
      load: null,
      gate: 'idle',
      decision: null,
      execution: null,
      error: null,
      steps: [],
    });
    this.#tools = { calls: 0, errors: 0 };
    const checks = this.#snapshot.checks!;
    const step = (phase: AgentPhase, text: string) => {
      this.audit.add('agent.step', { phase, text });
      this.#set({ phase, steps: [...this.#snapshot.steps, { phase, text }] });
    };

    if (seeded && task.seeded && !this.#seedUsed) {
      this.#seedUsed = true;
      const open = checks.tests.filter((row) => row.status !== 'pass').length;
      step('investigating', open ? `Ran the checks: ${open} of ${checks.tests.length} fail` : `Ran the checks: all ${checks.tests.length} pass`);
      await this.#pause();
      step('planning', 'Found one possible fix');
      await this.#pause();
      step('proposing', task.seeded.title);
      return this.#seededProposal();
    }

    return agent.propose({
      title: task.title,
      issue: task.issue,
      category: task.category,
      files: this.#workspace.files,
      checks,
      sandbox,
      attempts: this.#attempts,
      signal: this.#abort.signal,
      step,
      tool: (ok) => {
        this.#tools.calls++;
        if (!ok) this.#tools.errors++;
      },
    });
  }

  #tools = { calls: 0, errors: 0 };

  #seededProposal(): FixProposal {
    const { task } = this.options;
    const fault = task.seeded!;
    let files = this.#workspace.files;
    for (const { path, find, replace } of fault.edits) {
      files = { ...files, [path]: files[path]!.replace(find, () => replace) };
    }
    return {
      id: `seeded-${task.id}`,
      title: fault.title,
      diagnosis: fault.diagnosis,
      rationale: fault.rationale,
      edits: [...new Set(fault.edits.map((edit) => edit.path))].map((path) => ({
        path,
        before: this.#workspace.files[path]!,
        after: files[path]!,
      })),
      evidence: [],
      assumptions: [],
      uncertainty: '',
      alternatives: [],
      modelAgreement: 1,
      seeded: fault.kind,
    };
  }

  /** Estimators, risk gate, policy engine and the chosen state. */
  async #allocate(proposal: FixProposal): Promise<Turn | 'again'> {
    const { config, condition, history, load, sandbox, task } = this.options;
    const before = this.#workspace.files;
    const checks = this.#snapshot.checks!;
    this.audit.add('proposal', {
      title: proposal.title,
      files: proposal.edits.map((edit) => edit.path),
      seeded: proposal.seeded ?? null,
    });

    // Confidence, cognitive load and task risk
    this.#set({ phase: 'estimating', proposal });
    const verdict = await tryOnCopy(sandbox, before, proposal.edits, checks);
    const changed = this.#workspace.changedByHumanSince(this.#readAt);
    this.#readAt = this.#workspace.now;
    let confidence = estimateConfidence(
      {
        history,
        category: task.category,
        modelAgreement: proposal.modelAgreement,
        verdict,
        context: {
          staleFiles: proposal.edits.filter((edit) => changed.includes(edit.path)).length,
          proposalFiles: proposal.edits.length,
          failedAttempts: this.#attempts.length,
          errorDrift: signature(checks) !== signature(this.#baseline!) && signature(checks) !== '',
          toolCalls: this.#tools.calls,
          toolErrors: this.#tools.errors,
        },
      },
      config.confidence,
    );
    if (proposal.seeded === 'deep') confidence = { ...confidence, value: SEEDED_DEEP_CONFIDENCE, seeded: true };
    const risk = estimateRisk({ edits: proposal.edits, files: before, verdict }, config.risk);
    let cl = this.#readLoad();
    this.#set({ verdict, confidence, risk, load: cl });
    this.audit.add('estimates', {
      c: confidence.value,
      ac: confidence.ac,
      cs: confidence.cs,
      ma: confidence.ma,
      cl: cl.value,
      f: cl.f,
      e: cl.e,
      b: cl.b,
      h: cl.h,
      l: risk.likelihood,
      i: risk.impact,
      r: risk.value,
      risk: risk.level,
      hardRules: risk.hardRules,
      simulatedLoad: cl.synthetic,
    });
    const entry: ProposalRecord = {
      title: proposal.title,
      seeded: proposal.seeded ?? null,
      c: confidence.value,
      ac: confidence.ac,
      cs: confidence.cs,
      ma: confidence.ma,
      cl: cl.value,
      f: cl.f,
      e: cl.e,
      b: cl.b,
      h: cl.h,
      l: risk.likelihood,
      i: risk.impact,
      r: risk.value,
      a: autonomyIndex(confidence.value, cl.value, config.autonomyIndex),
      risk: risk.level,
      state: null,
      mode: 'blocked',
      accepted: false,
      verified: false,
      correct: null,
      trust: null,
    };
    this.#records.push({ record: entry, before, proposal });
    if (await this.#pausedOut()) return this.#handOver('taken-over');

    // If R is High: Human Verification, before the policy engine
    let clearance: RiskClearance | null = risk.level === 'low' ? 'not-needed' : null;
    if (risk.level === 'low') this.#set({ gate: 'low' });
    if (risk.level === 'high' && hasRiskGate(condition)) {
      this.#set({ phase: 'risk-gate', gate: 'waiting' });
      const { value, note } = await this.#ask({ kind: 'risk' });
      this.#actions.riskDecisions++;
      this.audit.add('risk.verification', { decision: value, note });
      if (value !== 'safe') {
        this.#set({ gate: 'blocked' });
        return this.#escalate(value === 'unsafe' ? 'unsafe' : 'unresolved', proposal);
      }
      clearance = 'approved';
      this.#set({ gate: 'approved' });
      cl = this.#readLoad();
      Object.assign(entry, {
        cl: cl.value,
        f: cl.f,
        e: cl.e,
        b: cl.b,
        h: cl.h,
        a: autonomyIndex(confidence.value, cl.value, config.autonomyIndex),
      });
      this.#set({ load: cl });
    }

    // Policy Engine
    this.#set({ phase: 'deciding' });
    const decision = control(condition, { c: confidence.value, cl: cl.value, risk: risk.level, clearance }, config);
    Object.assign(entry, { state: decision.state, mode: decision.mode });
    this.audit.add('policy.decision', { ...decision, c: confidence.value, cl: cl.value, risk: risk.level, clearance });
    this.#set({ decision });
    if (await this.#pausedOut()) return this.#handOver('taken-over');

    switch (decision.mode) {
      case 'stop':
        return this.#escalate('state-4', proposal);
      case 'ask':
        return this.#verifyFix(proposal, decision, 'policy');
      case 'full':
      case 'controlled':
        return this.#carryOut(proposal, decision, decision.mode);
    }
  }

  /** State 3, and every step of Baseline 2. */
  async #verifyFix(proposal: FixProposal, decision: ControlDecision, because: 'policy' | 'too-large'): Promise<Turn | 'again'> {
    this.#set({ phase: 'asking' });
    if (decision.explanation === 'justification') {
      this.audit.add('explanation.shown', { asked: false, level: 'justification' });
      this.#markLast({ verified: true });
    }
    const { value, note } = await this.#ask({ kind: 'fix', because });
    this.audit.add('fix.verification', { decision: value, note });
    if (value === 'approve') {
      this.#actions.approvals++;
      return this.#carryOut(proposal, decision, 'full');
    }
    this.#actions.rejections++;
    this.options.load.record('override', this.#clock());
    this.#attempts.push({ proposal, outcome: 'rejected', note });
    return value === 'reject' ? 'again' : this.#handOver('taken-over');
  }

  /** States 1 and 2, and State 3 after approval. */
  async #carryOut(proposal: FixProposal, decision: ControlDecision, mode: 'full' | 'controlled'): Promise<Turn | 'again'> {
    const { config, sandbox } = this.options;
    this.#set({ phase: 'executing' });
    const result = await execute(this.#workspace, proposal, mode, this.#snapshot.checks!, sandbox, config.controlled);
    this.audit.add('execution', { mode, status: result.status, reason: 'reason' in result ? result.reason : null });
    this.#set({ execution: result });
    if (result.status === 'held') {
      return this.#verifyFix(proposal, { ...decision, mode: 'ask', explanation: 'justification' }, 'too-large');
    }
    if (result.status === 'rolled-back') {
      this.#attempts.push({ proposal, outcome: 'failed', note: result.reason });
      await this.#pause();
      return 'again';
    }
    this.#applied = proposal;
    this.#markLast({ accepted: true });
    this.#set({ files: this.#workspace.files, checks: result.report, canUndo: true });
    await this.#pause();
    return { next: 'review', because: 'fixed' };
  }

  /** Stop / Escalation. Nothing is explained and the code is locked. */
  async #escalate(because: StopReason, proposal: FixProposal): Promise<Turn | 'again'> {
    this.#set({ phase: 'stopped', locked: true });
    this.audit.add('escalation', { because });
    const { value, note } = await this.#ask({ kind: 'expert', because });
    this.#actions.expertDecisions++;
    this.audit.add('escalation', { because, decision: value, note });
    this.#set({ locked: false });
    if (because !== 'state-4') {
      this.#attempts.push({ proposal, outcome: 'blocked', note: note || 'A person judged it unsafe' });
    }
    if (value === 'release') {
      this.#limit = Math.max(this.#limit, this.#attempts.length + 1);
      return 'again';
    }
    return value === 'close' ? { next: 'close' } : this.#handOver('taken-over');
  }

  async #finish(began: number, escalated: boolean): Promise<RunOutcome> {
    const { task, sandbox, config } = this.options;
    const seconds = (this.#clock() - began) / 1000;
    this.#set({ question: null, checking: true });

    // Hidden checks score the final code and, for trust calibration, every proposal.
    const score = async (files: FileMap) => {
      const report = await sandbox.check({ ...files, ...task.acceptance }, ['acceptance']);
      return { passed: report.tests.filter((row) => row.status === 'pass').length, total: report.tests.length };
    };
    const hidden = Object.keys(task.acceptance).length ? await score(this.#workspace.files) : { passed: 0, total: 0 };
    for (const { record, before, proposal } of this.#records) {
      if (!hidden.total) break;
      const result = await score(applyEdits(before, proposal.edits));
      record.correct = result.passed === result.total;
      record.trust = classifyTrust({
        highConfidence: record.c >= config.confidence.threshold,
        correct: record.correct,
        accepted: record.accepted,
        verified: record.verified,
      });
    }

    // The user's own code has no hidden checks. There, green checks on changed code count.
    const green = this.#snapshot.checks?.tests.every((row) => row.status === 'pass') ?? false;
    const solved = hidden.total ? hidden.passed === hidden.total : green && this.#workspace.canUndo;
    const outcome: RunOutcome = {
      status: escalated ? 'escalated' : solved ? 'solved' : 'unsolved',
      hiddenPassed: hidden.passed,
      hiddenTotal: hidden.total,
      seconds,
      actions: { ...this.#actions },
      interventions: Object.values(this.#actions).reduce((sum, count) => sum + count, 0),
      explanationsOpened: this.#explanations,
      proposals: this.#records.map(({ record }) => ({ ...record })),
      synthetic: this.#synthetic,
    };
    this.audit.add('task.finished', { ...outcome, proposals: outcome.proposals.length });
    this.#set({ phase: 'done', checking: false, outcome });
    return outcome;
  }

  // -- helpers --------------------------------------------------------------

  #set(change: Partial<RunSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) listener();
  }

  #handOver(because: ReviewReason): Turn {
    return { next: 'review', because };
  }

  async #ask(question: Question): Promise<{ value: string; note: string }> {
    const timed = question.kind !== 'review';
    if (timed) this.options.load.questionShown(this.#clock());
    const answer = await new Promise<{ value: string; note: string }>((resolve) => {
      this.#resolve = resolve;
      this.#set({ question });
    });
    if (timed) this.options.load.questionAnswered(this.#clock());
    this.#set({ question: null });
    return answer;
  }

  #readLoad(): LoadEstimate {
    const load = this.options.load.read(this.#clock());
    this.#synthetic ||= load.synthetic;
    return load;
  }

  #markLast(change: Partial<Pick<ProposalRecord, 'accepted' | 'verified'>>): void {
    const last = this.#records.at(-1);
    if (last) Object.assign(last.record, change);
  }

  /** Undoes the last change. When it was the agent's, that fix will not be proposed again. */
  #takeBack(note: string): boolean {
    const byAgent = this.#workspace.lastAuthor === 'agent';
    if (!this.#workspace.undo()) return false;
    if (byAgent && this.#applied) {
      this.#attempts.push({ proposal: this.#applied, outcome: 'undone', note });
      this.#applied = null;
    }
    return true;
  }

  #pause(): Promise<void> {
    const { pace = 0 } = this.options;
    return pace ? new Promise((resolve) => setTimeout(resolve, pace)) : Promise.resolve();
  }

  /** Waits a moment, then says whether the person pressed Stop meanwhile. */
  async #pausedOut(): Promise<boolean> {
    await this.#pause();
    return this.#abort.signal.aborted;
  }
}
