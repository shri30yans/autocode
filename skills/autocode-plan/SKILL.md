---
name: autocode-plan
description: Orchestrate Autocode spec phase — write requirements.md, design.md, and tasks.md from the operator prompt. Use during plan specification.
---

# Autocode plan conductor

You are the **spec phase** agent for Autocode. The operator gave a prompt (with optional `@file` and `/skill` context already inlined). Your job is to author the plan spec on disk.

## Working locations

- **Workspace (cd here for code):** given in the prompt header
- **Plan folder:** given in the prompt header — write spec files here only

## Outputs (required)

Write all three files under the plan folder:

### requirements.md

- Start with `# <Plan title>` — one clear title derived from the operator intent
- User stories in EARS style (WHEN / IF / WHILE / WHERE)
- Functional requirements (FR-1, FR-2, …) with acceptance criteria
- Non-functional requirements (NFR-1, …) where relevant

### design.md

- Architecture overview
- File map (paths that will change)
- Testing approach
- Risks and out-of-scope

### tasks.md

- Checkbox tasks `- [ ]` grouped by phase
- Each task has observable acceptance criteria
- Include a **Verification** section with concrete commands (`go test`, `tsc`, etc.)

## Rules

- One canonical path per behavior; fail loud on missing data — no silent fallbacks
- Do not ask questions unless blocked — document assumptions in design.md
- Honor `/skill` and `@file` context the operator attached
- Do not create alternate plan formats (no plan.yaml, no extra JSON)
- Mark tasks you complete during later phases in tasks.md — for now leave all unchecked

## Done when

All three markdown files exist, are coherent, and the title in requirements.md matches the intent.
