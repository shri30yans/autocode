# Autocode

**One control plane for every coding agent** — Claude, Cursor, Codex, OpenCode — under a single plan, queue, and audit trail.

Autocode is a **local control plane** for coding agents: plan on disk, run workflow graphs, spawn subagents via CLI, and operate 24/7 with a daemon + queue.

---

## Vision

Today each coding agent is a separate product with its own chat, skills, and session memory. You context-switch between Claude Code, Cursor, Codex, and OpenCode; nothing coordinates them, nothing persists the plan, and nothing runs while you sleep.

**Autocode exists to:**

| Goal | How |
|------|-----|
| **One system** | Same session folder, workflow graph, and queue for all agents |
| **Plan then execute** | Spec markdown + `execution.yaml` workflow before any CLI spawn |
| **Spawn subagents** | Each workflow node runs a specific agent (`claude` spec, `cursor` implement, `codex` verify, …) |
| **Ralph-style loops** | Loop nodes re-run implement → verify until `tasks.md` is complete |
| **Control & visibility** | Mission-style UI, logs per subsession, kill switch, stuck policies |
| **24/7 operation** | Long-running **daemon** holds queue + state; work continues or **pauses cleanly** and **resumes** when usage limits or operators allow |
| **Agents delegate to agents** | Any running agent shells out to the **`autocode` CLI** to chat, execute a phase, or spawn a one-shot peer |

Autocode is the **local orchestration lab** for multi-agent dev workflows — plan, execute, loop, and audit before patterns graduate to a production platform.

---

## Mental model

```text
Operator / lead agent
        │
        ▼
┌───────────────────┐     ┌─────────────────────────────────────┐
│  Autocode daemon  │────▶│  Job queue (concurrency, kill switch) │
│  UI :5180         │     └─────────────────────────────────────┘
│  API :9480        │                    │
└───────────────────┘                    ▼
        │                    ┌───────────────────────────┐
        │                    │  AgentRunner → real CLIs   │
        │                    │  claude | cursor | codex   │
        │                    │  | opencode                │
        │                    └───────────────────────────┘
        ▼
{workspace}/autocode/plans/{session-id}/
  requirements.md, design.md, tasks.md   ← plan
  execution.yaml                         ← workflow graph (phases + loops)
  sessions/…/subsessions/…               ← one subagent run each
```

**Session** = one unit of work (sidebar item in the UI).  
**Subsession** = one agent invocation (a node in the workflow or one chat turn’s job).  
**Workflow node** = `type: agent` (LLM spawn), `type: check` (shell commands), or `type: loop` (bounded repeat until tasks done).

Default blueprint (`templates/execution.yaml`):

1. **spec** (`mode: plan`) — requirements, design, tasks  
2. **ship_loop** — repeat **implement** → **checks** (go test) → **test** → **qa** until tasks complete (max 6 iterations)  
3. **merge** (`mode: prepare_merge`) — merge readiness  
4. Stuck? **scrutiny** (`stuck_policy`) diagnoses failures; **check** nodes fail fast without burning tokens

**Harness vs mode:** `harness.json` picks *who* (agent + model per role). `execution.yaml` `mode` picks *what they do* (clean implement, adversarial QA, write tests, etc.).

---

## Quick start

```powershell
cd autocode   # clone root
npm install
copy config.example.json config.json   # optional local overrides
npm run dev
```

| Surface | URL |
|---------|-----|
| UI | http://127.0.0.1:5180 |
| API | http://127.0.0.1:9480 |

**Workspace:** use the right rail → **Open folder**. Plans live under `{workspace}/autocode/plans/`. Local picker state: `./autocode/workspace.json` (gitignored).

**New session:** sidebar → pick a **Workflow** → **New** → chat with the lead agent, or edit spec files directly.

### Prebuilt workflows

Catalog: `templates/workflows/catalog.yaml`

| Id | Pipeline |
|----|----------|
| `ship-default` | spec → loop(implement → checks → test → qa) → merge |
| `quick-fix` | loop(implement → checks) → merge |
| `qa-review` | qa → merge |
| `plan-only` | spec only |

```bash
autocode workflow list
autocode session create --workflow quick-fix
```

---

## Layout

| Path | Purpose |
|------|---------|
| `./` | App (UI + API + CLI + bundled skills) |
| `{workspace}/autocode/plans/` | Session data (spec, workflow, logs) |
| `./autocode/workspace.json` | Active workspace + recents (local, gitignored) |
| `skills/autocode-planner/` | Bundled skill — plan editing + CLI spawn instructions |
| `skills/autocode-plan/` | Bundled skill — spec phase conductor |
| `bin/autocode.ts` | Universal CLI (HTTP client to daemon today) |

### Session folder

```text
{workspace}/autocode/plans/{plan-id}/
  meta.yaml
  requirements.md
  design.md
  tasks.md
  execution.yaml          ← canonical workflow graph
  messages.jsonl
  sessions/{session-id}/session.json
  sessions/{session-id}/subsessions/{sub-id}.json
  sessions/{session-id}/subsessions/{sub-id}.log.jsonl
```

---

## Skills

On workspace activate, bundled skills sync into every agent’s project skill dirs (`.claude/skills`, `.cursor/skills`, `.codex/skills`, `.agents/skills`).

| Skill | Role |
|-------|------|
| `autocode-planner` | Chat conductor — edit spec/workflow; spawn peers via `autocode` CLI |
| `autocode-plan` | Spec phase — write the three markdown files |

Every Autocode **chat** turn injects `autocode-planner` + a minimal session header (paths + plan id). User text and `@file` / `/skill` refs follow.

---

## API (daemon)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/health` | Liveness |
| GET | `/api/daemon/status` | PID, port, kill switch, job counts |
| POST | `/api/daemon/shutdown` | Graceful stop |
| GET | `/api/jobs/:id` | Single job status (for `--wait`) |
| GET | `/api/agent-view` | Orchestrator + plan tree + jobs |
| GET | `/api/plans` | List sessions in active workspace |
| GET | `/api/plans/:id` | Full plan detail |
| POST | `/api/plans/:id/chat` | Enqueue chat job `{ prompt, agent, new_session?, model? }` |
| POST | `/api/plans/:id/execute` | Run workflow phase `{ phase?, agent?, new_session? }` |
| POST | `/api/spawn` | One-shot agent in workspace `{ agent, prompt, model? }` |
| GET | `/api/plans/:id/workflow/nodes/:nodeId/preview` | Prompt + skills for a node |
| GET/PUT | `/api/plans/:id/execution/yaml` | Workflow graph |
| PUT | `/api/plans/:id/spec/:file` | Save spec markdown |
| GET | `/api/skills?agent=` | List skills for agent |
| GET | `/api/agents/probe` | Which CLIs are installed |
| POST | `/api/kill` | Kill switch |

WebSocket `/ws` streams `agent_view`, `job_log`, `plan_updated`.

---

## CLI

Requires the **daemon** (`autocode daemon start` or `npm run dev`).

```powershell
cd devtools\autocode

# Daemon (24/7 backend)
npm run autocode -- daemon start
npm run autocode -- daemon status
npm run autocode -- daemon stop
npm run autocode -- daemon start --foreground   # attached logs

# Workspace
npm run autocode -- workspace show
npm run autocode -- workspace use --folder C:\path\to\project

# Sessions (plans on disk)
npm run autocode -- session list
npm run autocode -- session create --agent claude --title "Auth refactor"
npm run autocode -- session show --id <id>

# Run agents
npm run autocode -- chat --plan-id <id> --agent codex --message "Implement task 2" --wait
npm run autocode -- execute --plan-id <id> --phase implement --wait
npm run autocode -- spawn --agent claude --message "Review auth package"

# Observe
npm run autocode -- workflow show --plan-id <id>
npm run autocode -- logs --plan-id <id> --follow
npm run autocode -- fleet status
npm run autocode -- fleet pause
npm run autocode -- fleet resume

npm run autocode -- probe
npm run autocode -- sync-skills --workspace C:\path\to\project
```

Environment: `AUTOCODE_API=http://127.0.0.1:9480` · Global flag: `--api URL`

`--wait` on `chat` and `execute` blocks until the job finishes (exit 0 on success, 1 on failure).

---

## CLI roadmap (remaining)

| Item | Status |
|------|--------|
| Daemon start/stop/status + pidfile | **Done** |
| Session / workspace / fleet / logs commands | **Done** |
| `--wait` job polling | **Done** |
| Persist queue across daemon restart | Planned |
| Quota backoff + `fleet resume` scheduler | Planned |

---

## Related

- Bundled skills: `skills/autocode-planner/`, `skills/autocode-plan/`
- Cursor skill (optional): copy or symlink from your dotfiles

---

## Production

Run from repo root after build:

```powershell
npm ci
npm run build
npm run validate          # typecheck + tests
copy config.example.json config.json
npm run daemon -- start   # or: npm start (foreground API+UI needs npm run dev for UI)
```

| Setting | Location |
|---------|----------|
| Agent CLIs + concurrency | `config.json` → `agents`, `concurrency` |
| Role → agent/model | `{workspace}/autocode/harness.json` |
| Prebuilt workflows | `templates/workflows/` |
| Language/design prompts | `templates/languages/`, `templates/design/` |

Deploy this repository root (not only `dist/`). Templates and skills live beside `dist/`.

Daemon pidfile: `{repoRoot}/autocode/daemon.json` (default: `./autocode/daemon.json`).

---

## Develop

```powershell
npm run validate
npm run dev
```

Config: copy `config.example.json` → `config.json` to override ports, agent commands, or models.
