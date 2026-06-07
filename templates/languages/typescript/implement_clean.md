## TypeScript — implement @ {root_label}

Work under `{root}`. Read neighboring files before adding patterns.

### Idioms
- Strict types on domain data — no `any` for ids, status, or wire shapes
- Parse once at boundaries (Zod/io-ts/etc. only if the repo already uses them)
- Prefer explicit unions over optional fields smuggled as phase
- Async errors propagate; no empty `catch`
- Match import style, file naming, and test runner already in this tree

### Before marking tasks done
- Run typecheck and tests from `{root}` when tasks.md lists them
