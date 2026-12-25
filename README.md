# Agentic AI Debugging Framework

A debugging agent that decides, for every fix, how much it may do on its own. The decision depends on three things: how confident the agent is, how busy the user is, and how risky the change is.

**Live app:** https://programmingwithht.github.io/agentic-ai-debugging-framework/

![The workbench: the framework diagram with live values, and a high-risk change waiting for approval](docs/workbench.png)

The agent works on real Python projects. It runs their checks, finds the cause, tries a fix on a copy, and proposes it. All Python code runs in the browser, in a sandboxed CPython 3.14.

## The framework

Every box of the framework diagram is one module.

| Box in the diagram | Code |
| --- | --- |
| Agentic Debugging Core (SWE-Agent): issue investigation, planning, fix proposal | [`core/src/agent`](core/src/agent) |
| Confidence Estimator, C = ⅓·Ac + ⅓·Cs + ⅓·Ma | [`core/src/estimators/confidence.ts`](core/src/estimators/confidence.ts) |
| Cognitive Load Estimator, CL = ¼·F + ¼·E + ¼·B + ¼·H | [`core/src/estimators/cognitiveLoad.ts`](core/src/estimators/cognitiveLoad.ts) |
| Task Risk Estimator, R = L × I | [`core/src/estimators/taskRisk.ts`](core/src/estimators/taskRisk.ts) |
| Policy Engine: decision rules and guardrails | [`core/src/policy/engine.ts`](core/src/policy/engine.ts) |
| Human Verification, Stop / Escalation, States 1 to 4 | [`core/src/run.ts`](core/src/run.ts) |
| Dynamic Feedback Loop, telemetry and post-task data | [`core/src/feedback.ts`](core/src/feedback.ts) |
| Evaluation Outcomes: TA, TCT, HIF, UTS, USS, NASA-TLX | [`core/src/evaluation`](core/src/evaluation) |

The rules:

| | CL < 0.5 | CL ≥ 0.5 |
| --- | --- | --- |
| **C ≥ 0.7** | **State 1, Autonomy.** Applies the fix, reports in one line | **State 2, Controlled Execution.** Applies it within limits, summary later |
| **C < 0.7** | **State 3, Human Verification.** Gives reasons and waits for approval | **State 4, Stop / Escalation.** Locks the code, explains nothing, waits for an expert |

A high-risk change goes to a person first. Only when it is approved as safe does it reach the policy engine. If not, it is blocked.

### What the diagram fixes, and what this prototype chose

The diagram sets the boxes, the arrows, the four states and the limits for C and CL. It leaves other things open. These are choices of this prototype, all in [`core/src/config.ts`](core/src/config.ts) and easy to change:

- **F, E, B and H** are read as interaction **f**requency, **e**rrors and overrides, **b**acktracking, and **h**esitation.
- **R is high from 0.30.** It is always high when a change deletes files, runs system commands or edits the checks.
- **Ac starts at 0.70**, the limit itself, so that a new agent neither gains nor loses autonomy. Then it follows the logged results.
- **Ma** is the mean of two votes: how far the model's own paths agree, and the share of failing checks that the fix turns green. If no check shows the problem, the second vote is 0.
- **"Controlled"** in State 2 means at most 2 files and 40 lines, with a checkpoint and automatic rollback.

NASA-TLX is stored for evaluation only and never changes CL.

## Run it

Needs Node 22.13 or later.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # core and server, with real Python
npm run build && npm start   # production build on http://localhost:8080
```

### The two agents

- **Repair engine.** Works without a language model, so it needs no key and behaves the same for everyone. It knows import, version, syntax and tensor shape errors.
- **Claude.** Investigates with tools, tries fixes on a copy, and has each proposal reviewed by a second, independent call. It is not limited to known error types, so it can work on your own code too.

To use Claude, copy `.env.example` to `.env`, add your API key and start the server. The key stays on the server; the browser never sees it.

## Host it

| Where | Agent | Study data |
| --- | --- | --- |
| **GitHub Pages** (every push to `main` publishes it) | Repair engine | Stays in each browser. Export and merge the files on the Outcomes page |
| **An artifact on claude.ai** (the content of `web/dist`) | Repair engine and Claude, on the viewer's own Claude account | With the page, only for its owner and editors. Other people's results stay in their browser |
| **Your own server** (Docker) | Repair engine and Claude | One shared SQLite database |

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/ProgrammingWithHT/agentic-ai-debugging-framework)

```bash
docker build -t agentic-debugging .
docker run -p 8080:8080 -v debugging-data:/data \
  -e ANTHROPIC_API_KEY=... -e RESEARCHER_KEY=choose-a-long-one agentic-debugging
```

| Variable | Meaning |
| --- | --- |
| `ANTHROPIC_API_KEY` | Turns on Claude. Without it the repair engine is used |
| `CLAUDE_MODEL` | Default `claude-opus-5-6` |
| `RESEARCHER_KEY` | Needed to read, export or delete study results |
| `DATABASE_FILE` | Default `data/study.sqlite`, in Docker `/data/study.sqlite` |
| `DAILY_TURNS` | Most Claude requests per day for the whole server, default 2000 |

Render's free plan has no permanent disk, so results are lost when the service restarts. Use a plan with a disk mounted at `/data` before you collect real data.

## Run a study

The Study page runs a within-subject experiment: three conditions with three tasks each, in Latin-square order. Twelve participants give 108 observations.

| Condition | How the agent works |
| --- | --- |
| Baseline 1 | Always autonomous, explains only when asked |
| Baseline 2 | Asks before every change, gives details only when C < 0.7 |
| Proposed | The framework above |

After every task it asks the NASA-TLX questions, and after every condition five statements on trust and five on satisfaction. The Outcomes page shows only what was measured and exports CSV and JSON.

Before you collect data:

- **Get ethics approval.** One fix per condition is wrong on purpose, to see how people react. Participants learn this on the last page. You can switch it off.
- **Set up each session yourself** and then hand over the screen. The setup page and this repository name the planted faults.
- **Replace the trust and satisfaction statements** in [`questionnaires.ts`](core/src/evaluation/questionnaires.ts) with your validated instrument. The ones here are placeholders.
- **CL is a proxy.** It is built from clicks, errors and pauses, and has not been validated against a physiological measure.

## Layout

```
core/     the framework, the agents, the debugging tasks and their tests
  tasks/  ten small Python projects: visible checks, hidden checks, planted faults
web/      the app (React)
server/   Claude and shared study data (Express, SQLite)
```

To add a debugging task, copy a folder in `core/tasks` and add its name to the list in `core/src/tasks/index.ts`.

## Credit

The framework was designed for an MS thesis on human interaction with agentic AI at the University of Engineering and Technology, Lahore. Comments that mention "the thesis" mean that work. Add the full citation here once it is published.

No licence has been chosen yet.
