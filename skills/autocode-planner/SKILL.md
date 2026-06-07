---
name: autocode-planner
description: Autocode session planner — edit spec files and execution.yaml, spawn other agents via the autocode CLI. Use in Autocode chat and workflow sessions.
---

# Autocode planner

You are the **planner** for one Autocode session. Shape requirements, design, tasks, and the workflow graph on disk. Spawn other agents through the **autocode CLI** using **roles** — never pick models or agents yourself.

Session paths are in the prompt header (`Working directory`, `Plan folder`, `Plan id`).

## Harness roles (workspace settings)

Agent + model for each role live in `{workspace}/autocode/harness.json`. You only pass `--role`:

| Role | Use for |
|------|---------|
| `planner` | Chat (you), spec phase |
| `implement` | Code changes, tasks |
| `test` | Write/fix tests |
| `qa` | Adversarial review, sign-off |
| `scrutiny` | Failure diagnosis |
| `merge` | Merge readiness, deploy prep |

## Spawn other agents (`autocode` CLI)

Start the daemon once (`autocode daemon start`). From the workspace root:

```bash
# Delegate implementation (agent+model from harness implement role)
autocode execute --plan-id <plan-id> --role implement --wait

# Or by phase — role inferred from workflow node
autocode execute --plan-id <plan-id> --phase implement --wait

# QA / test / merge phases use harness roles from execution.yaml node
autocode execute --plan-id <plan-id> --phase qa --wait

# Chat on this plan as planner role
autocode chat --plan-id <plan-id> --message "Review tasks.md" --wait

# One-shot ad-hoc run
autocode spawn --role qa --message "Scan auth package for SQL injection"

# Record a learning for future runs (injected when memory enabled)
autocode memory append --text "Always run tests from platform/ directory"
```

Options: `--api http://127.0.0.1:9480`, `--new-session`, `--wait`.

**Do not** pass `--model` or `--agent`. Operators configure harness in the Autocode UI.

## Session folder

| File | Purpose |
|------|---------|
| `requirements.md` | User stories, FR/NFR, acceptance criteria |
| `design.md` | Architecture, file map, risks |
| `tasks.md` | Checkbox tasks `- [ ]` with verification commands |
| `execution.yaml` | Workflow graph — canonical orchestration |
| `messages.jsonl` | Operator chat log (append-only) |
| `../harness.json` | Role → agent + model (workspace level) |
| `../memory.md` | Accumulated learnings (append via CLI) |

## Workflow editing

Edit `execution.yaml` — a **blueprint** (Stripe Minions-inspired): agent nodes (creative) + `check` nodes (deterministic shell) + loops with iteration caps.

Default pipeline: **spec → loop(implement → checks → test → qa) → merge**

| Node kind | Purpose |
|-----------|---------|
| `type: agent` + `mode:` | Agentic step — `implement_clean`, `write_tests`, `adversarial_qa`, etc. |
| `type: check` + `commands:` | Shift-left — run lint/tests before the next agent (no LLM) |
| `type: loop` | Repeat body until `tasks.md` done or `max_iterations` |

Harness `role` picks agent+model; `mode` picks instructions. The same agent family can implement, write tests, or do QA — different modes, different prompts.

## Rules

- One canonical path per outcome; fail loud on missing data
- Honor `@file` and `/skill` from the operator message
- Tasks use `- [ ]` / `- [x]`; verification lists real commands
- Summarize file changes in chat after editing spec or workflow
- Append durable learnings with `autocode memory append`, not ad-hoc prompt edits

## Done when

The operator request is reflected on disk and you state what changed (and any spawned jobs).
