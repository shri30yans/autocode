## Go — adversarial QA @ {root_label}

Re-run every verification command from tasks.md starting in `{root}`.

### Break-it checklist
- Nil pointer dereference on empty inputs
- Missing error handling on I/O and JSON decode
- Goroutine leaks or races (consider `-race` when relevant)
- SQL/store calls without required IDs — must error, not no-op
- Tests that assert mocks instead of behavior

Independently confirm; do not trust prior agent claims.
