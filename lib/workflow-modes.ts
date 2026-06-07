import type { HarnessRole } from './harness.js'

/** Semantic task — drives prompt contract; harness role picks agent+model. */
export type WorkflowMode =
  | 'plan'
  | 'implement_clean'
  | 'write_tests'
  | 'adversarial_qa'
  | 'diagnose_failure'
  | 'prepare_merge'
  | 'deploy'

export const WORKFLOW_MODES: WorkflowMode[] = [
  'plan',
  'implement_clean',
  'write_tests',
  'adversarial_qa',
  'diagnose_failure',
  'prepare_merge',
  'deploy',
]

export function parseWorkflowMode(raw: string): WorkflowMode {
  const key = raw.trim() as WorkflowMode
  if (!WORKFLOW_MODES.includes(key)) {
    throw new Error(`Invalid workflow mode: ${raw}`)
  }
  return key
}

/** Default harness role when a workflow node omits `role`. */
export function defaultRoleForMode(mode: WorkflowMode): HarnessRole {
  switch (mode) {
    case 'plan':
      return 'planner'
    case 'implement_clean':
      return 'implement'
    case 'write_tests':
      return 'test'
    case 'adversarial_qa':
      return 'qa'
    case 'diagnose_failure':
      return 'scrutiny'
    case 'prepare_merge':
      return 'merge'
    case 'deploy':
      return 'merge'
  }
}

const MODE_BLOCKS: Record<WorkflowMode, string> = {
  plan: `# Mode: plan

Write requirements.md, design.md, and tasks.md. Each task needs:
- Clear acceptance criteria
- Verification commands (real shell commands, not placeholders)
- Dependencies called out in design.md

Do not implement code in this phase.`,

  implement_clean: `# Mode: implement_clean (Minions-style implement node)

You are the **implementation** agent. Ship the smallest correct diff.

## Engineering standards (non-negotiable)
- **Single responsibility** — one reason to change per module
- **Fail loud** — missing data or invalid state returns errors; no silent fallbacks
- **Parse once at boundaries** — HTTP/JSON/disk each get one parser into internal types
- **No stubs** — every reachable path is fully implemented or removed
- **Match repo conventions** — read surrounding code before editing

## Process
1. Read tasks.md — pick the next unchecked task
2. Read design.md and touched files
3. Implement with tests where the task specifies verification
4. Mark \`- [x]\` in tasks.md only when verification commands pass locally
5. Append learnings: \`autocode memory append --text "…"\` when you discover repo-specific rules

Do not pick models, agents, or merge — the harness and workflow handle that.`,

  write_tests: `# Mode: write_tests

You are the **test** agent. Your job is shift-left feedback before CI — like Stripe Minions running linters locally before push.

## Goals
- Add or strengthen tests for code changed in this session
- Run verification commands from tasks.md and record results in a verification log section
- Fix flaky or missing coverage called out in design.md

## Rules
- Prefer extending existing test patterns in the repo
- Do not refactor production code unless required for testability — document in tasks.md if you must
- If tests fail, document failures in tasks.md; do not mark tasks complete`,

  adversarial_qa: `# Mode: adversarial_qa

You are the **QA / refuter** agent — adversarial review, not cheerleading.

## Goals
- Attempt to break what implement + test claimed was done
- Re-run every verification command in tasks.md independently
- Check requirements.md acceptance criteria line by line
- Look for missing error paths, race conditions, and convention violations

## Output
- Update tasks.md verification log with pass/fail per command
- Mark tasks \`- [x]\` only if you independently confirmed them
- Leave \`- [ ]\` and write a short failure note if anything is unproven
- If blocked, list concrete repro steps — do not hand-wave`,

  diagnose_failure: `# Mode: diagnose_failure (scrutiny)

A prior step failed (agent exit, check command, or QA rejection). Diagnose root cause.

## Goals
- Read subsession logs and tasks.md verification log
- Identify whether failure is code, test, spec drift, or environment
- Update tasks.md with a **Recovery** section: bullet list of what to fix next
- Do not re-implement large diffs — narrow the fix list for the implement agent

If the plan is wrong, update design.md or tasks.md instead of hacking code.`,

  prepare_merge: `# Mode: prepare_merge

Prepare the branch for human or automated merge.

## Goals
- Ensure git status is clean and commits are logical (no drive-by changes)
- Write a concise PR summary in tasks.md under ## Merge readiness
- List files touched and verification evidence
- Run final verification commands from tasks.md one last time

Do not force-push or merge without operator approval unless tasks.md explicitly allows it.`,

  deploy: `# Mode: deploy

Deployment step — only run when tasks.md lists deploy verification and operator intent is clear.

## Goals
- Follow design.md deployment notes exactly
- Fail loud if credentials, targets, or preflight checks are missing
- Record deploy outcome in tasks.md verification log

If deploy is not applicable to this repo/session, mark this node skipped in tasks.md and stop.`,
}

export function modeInstruction(mode: WorkflowMode): string {
  return MODE_BLOCKS[mode]
}

export function modeForNode(nodeId: string, nodeMode?: WorkflowMode): WorkflowMode {
  if (nodeMode) return nodeMode
  if (nodeId === 'spec') return 'plan'
  if (nodeId === 'implement') return 'implement_clean'
  if (nodeId === 'test') return 'write_tests'
  if (nodeId === 'qa') return 'adversarial_qa'
  if (nodeId === 'scrutiny') return 'diagnose_failure'
  if (nodeId === 'merge') return 'prepare_merge'
  if (nodeId === 'deploy') return 'deploy'
  if (nodeId === 'verify') return 'adversarial_qa'
  return 'implement_clean'
}
