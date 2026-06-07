## React + Tailwind UI

When editing components under a Tailwind/React tree:

- Extend existing `tailwind.config` tokens — no ad-hoc hex in class strings unless the repo already does
- Use `cn()` / `clsx` helpers if present for conditional classes
- Prefer composition over prop explosion on shared components
- Keep accessibility: focus rings, labels on inputs, semantic headings
- Co-locate component styles with established folder conventions (`components/ui`, etc.)

Verify typecheck and lint scripts from package.json after UI edits.
