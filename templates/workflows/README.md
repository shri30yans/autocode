# Prebuilt workflows

YAML blueprints under `templates/workflows/`. Selected when creating a session (UI or CLI).

## Catalog

`catalog.yaml` lists available workflows. The `default` id is used when none is chosen.

## Bundled workflows

| Id | Use when |
|----|----------|
| `ship-default` | Full feature: plan → implement loop → merge |
| `quick-fix` | Tasks already written; implement → checks → merge |
| `qa-review` | Adversarial QA + merge readiness only |
| `plan-only` | Spec/tasks only; run phases manually later |

## CLI

```bash
autocode workflow list
autocode session create --workflow quick-fix
```

## Workspace custom workflows

Add `{workspace}/autocode/workflows/catalog.yaml` and yaml files alongside it.  
Ids must not collide with bundled workflows.

Each workflow file is a full execution config (same schema as plan `execution.yaml`):

- `auto_advance`, `stuck_policy`, `scrutiny`
- `workflow.nodes` — agent | check | loop
- `workflow.edges`

Fleet concurrency (parallel agent jobs) is configured in `config.json` → `concurrency`, not in workflow YAML.
