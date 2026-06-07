import type { WorkflowMode } from '../workflow-modes.js'
import { detectDesignPacks } from '../design/detect.js'
import { loadDesignPrompt } from '../design/load.js'
import { isDesignGuidedMode } from '../design/types.js'
import { detectLanguageRoots } from '../languages/detect.js'
import { fillCommandTemplate, loadLanguageModePrompt } from '../languages/load.js'
import { languageDefinition } from '../languages/registry.js'
import { isLanguageGuidedMode } from '../languages/types.js'
import { pathScopeFromDesign, rootMatchesScope } from './scope.js'

export interface ComposeGuidanceInput {
  templatesRoot: string
  workspaceFolder: string
  mode: WorkflowMode
  designMd?: string
}

function rootLabel(root: string): string {
  return root || '(workspace root)'
}

export function composeAgentGuidance(input: ComposeGuidanceInput): string | null {
  if (!isLanguageGuidedMode(input.mode) && !isDesignGuidedMode(input.mode)) {
    return null
  }

  const roots = detectLanguageRoots(input.workspaceFolder)
  const scope = input.designMd ? pathScopeFromDesign(input.designMd) : null
  const parts: string[] = []

  if (isLanguageGuidedMode(input.mode) && roots.length) {
    parts.push('## Language guidance')
    for (const detected of roots) {
      if (scope && !rootMatchesScope(detected, scope)) continue
      const def = languageDefinition(detected.lang)
      const block = loadLanguageModePrompt(input.templatesRoot, input.workspaceFolder, detected.lang, input.mode, {
        root: detected.root,
        rootLabel: rootLabel(detected.root),
      })
      if (!block) continue
      parts.push(`### ${def.label} @ ${rootLabel(detected.root)}`, block)
      const cmdLines = formatCommandLines(def, detected.root)
      if (cmdLines) parts.push(cmdLines)
    }
  }

  if (isDesignGuidedMode(input.mode)) {
    const packs = detectDesignPacks(input.workspaceFolder)
    for (const pack of packs) {
      const block = loadDesignPrompt(input.templatesRoot, input.workspaceFolder, pack.id)
      if (!block) continue
      parts.push(`## Design: ${pack.label}`, block)
      if (pack.suggest_skills.length) {
        parts.push(`Suggested skills: ${pack.suggest_skills.map(s => `@skill ${s}`).join(', ')}`)
      }
    }
  }

  if (!parts.length) return null
  return parts.join('\n\n')
}

function formatCommandLines(
  def: ReturnType<typeof languageDefinition>,
  root: string,
): string | null {
  const lines: string[] = []
  lines.push(`Verify: \`${fillCommandTemplate(def.commands.test, root)}\``)
  if (def.commands.typecheck) {
    lines.push(`Typecheck: \`${fillCommandTemplate(def.commands.typecheck, root)}\``)
  }
  if (def.commands.lint) {
    lines.push(`Lint: \`${fillCommandTemplate(def.commands.lint, root)}\``)
  }
  return lines.join('\n')
}
