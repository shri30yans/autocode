## Go — implement @ {root_label}

Work under `{root}`. Match existing package layout and naming in that tree.

### Idioms
- Return `(T, error)` for fallible operations; wrap with `%w` when adding context
- Use table-driven tests with subtests where the repo already does
- No `panic` for domain or I/O failures
- Context-first APIs for anything that can block or cancel
- Keep handlers thin; validate at boundaries, not deep in helpers

### Before marking tasks done
- Run: `{root_cd}go test ./...`
- Only check off tasks when verification commands pass from `{root}`
