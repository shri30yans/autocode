## Go — tests @ {root_label}

Extend tests under `{root}` using patterns already in the repo.

### Focus
- Table-driven `_test.go` next to production code unless the repo uses a `testdata/` layout
- Cover error paths and boundary inputs, not only happy paths
- Use `t.Parallel()` only when existing tests in the package do

### Commands
- `{root_cd}go test ./...`
- If the task lists race-sensitive code: `{root_cd}go test -race ./...`

Document command output in tasks.md verification log.
