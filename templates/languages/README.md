# Language guidance (bundled)

Per-language, per-mode instructions live as **separate markdown files** — not YAML.

```text
templates/languages/
  go/
    implement_clean.md
    write_tests.md
    adversarial_qa.md
    diagnose_failure.md
  typescript/
    implement_clean.md
    …

templates/design/
  agency-os/ui.md
  react-tailwind/ui.md
```

## Variables in language markdown

| Token | Meaning |
|-------|---------|
| `{root}` | Relative directory (`platform`, `web`, or `.`) |
| `{root_label}` | Display label for prompts |
| `{root_cd}` | `cd {root} && ` or empty at workspace root |

## Registry (TypeScript)

Detection markers and shell commands: `lib/languages/registry.ts`  
Design pack markers: `lib/design/registry.ts`

Add a language: create the markdown files, register in `registry.ts`.  
Add a mode block: add `{mode}.md` under each language directory that needs it.

Composition: `lib/guidance/compose.ts` — called from phase prompts for coding modes.
