## TypeScript — tests @ {root_label}

Add or fix tests under `{root}` using the repo's existing runner (Vitest/Jest/etc.).

### Focus
- Test behavior and public contracts, not implementation details
- Prefer colocated `*.test.ts` / `*.spec.ts` naming already in the tree
- For React: Testing Library patterns if the repo uses them

### Commands
- `{root_cd}npm test` or the script named in package.json
- `{root_cd}npm run typecheck` when present

Record output in tasks.md verification log.
