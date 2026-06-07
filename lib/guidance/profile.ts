import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { detectDesignPacks } from '../design/detect.js'
import { detectLanguageRoots } from '../languages/detect.js'
import {
  fillCommandTemplate,
  resolveDesignPromptFile,
  resolveLanguagePromptFile,
} from '../languages/load.js'
import { languageDefinition } from '../languages/registry.js'
import { LANGUAGE_GUIDED_MODES, type LanguageId } from '../languages/types.js'
import type { WorkflowMode } from '../workflow-modes.js'

export interface AppliedPromptView {
  mode: WorkflowMode
  relative_label: string
  absolute_path: string
  source: 'workspace' | 'bundled'
  exists: boolean
}

export interface LanguageStackView {
  lang: LanguageId
  label: string
  root: string
  root_label: string
  markers: string[]
  commands: {
    test: string
    typecheck?: string
    lint?: string
  }
  prompts: AppliedPromptView[]
}

export interface DesignStackView {
  id: string
  label: string
  markers_matched: string[]
  prompts: AppliedPromptView[]
}

export interface WorkspaceStackProfile {
  stack_id: string
  stack_label: string
  detected_at: string
  language_count: number
  languages: LanguageStackView[]
  design: DesignStackView[]
  guided_modes: WorkflowMode[]
}

function rootLabel(root: string): string {
  return root || '(workspace root)'
}

function stackLabel(languages: LanguageStackView[]): { id: string; label: string } {
  if (!languages.length) {
    return { id: 'none', label: 'No languages detected' }
  }
  if (languages.length === 1) {
    const l = languages[0]!
    return {
      id: l.lang,
      label: `${l.label} @ ${l.root_label}`,
    }
  }
  const names = languages.map(l => l.label).join(' + ')
  return { id: languages.map(l => l.lang).join('+'), label: `${names} (polyglot)` }
}

function matchedMarkers(workspaceFolder: string, markers: string[]): string[] {
  return markers.filter(m => existsSync(join(workspaceFolder, m)))
}

export function buildWorkspaceStackProfile(
  templatesRoot: string,
  workspaceFolder: string,
): WorkspaceStackProfile {
  const detected = detectLanguageRoots(workspaceFolder)
  const languages: LanguageStackView[] = detected.map(d => {
    const def = languageDefinition(d.lang)
    const rl = rootLabel(d.root)
    const prompts: AppliedPromptView[] = LANGUAGE_GUIDED_MODES.map(mode => {
      const file = resolveLanguagePromptFile(templatesRoot, workspaceFolder, d.lang, mode)
      return {
        mode,
        relative_label: file.relative_label,
        absolute_path: file.absolute_path,
        source: file.source,
        exists: file.exists,
      }
    })
    return {
      lang: d.lang,
      label: def.label,
      root: d.root,
      root_label: rl,
      markers: def.markers,
      commands: {
        test: fillCommandTemplate(def.commands.test, d.root),
        typecheck: def.commands.typecheck
          ? fillCommandTemplate(def.commands.typecheck, d.root)
          : undefined,
        lint: def.commands.lint ? fillCommandTemplate(def.commands.lint, d.root) : undefined,
      },
      prompts,
    }
  })

  const activeDesign = detectDesignPacks(workspaceFolder)
  const design: DesignStackView[] = activeDesign.map(pack => {
    const file = resolveDesignPromptFile(templatesRoot, workspaceFolder, pack.id)
    return {
      id: pack.id,
      label: pack.label,
      markers_matched: matchedMarkers(workspaceFolder, pack.markers),
      prompts: [
        {
          mode: 'implement_clean' as WorkflowMode,
          relative_label: file.relative_label,
          absolute_path: file.absolute_path,
          source: file.source,
          exists: file.exists,
        },
      ],
    }
  })

  const { id, label } = stackLabel(languages)

  return {
    stack_id: id,
    stack_label: label,
    detected_at: new Date().toISOString(),
    language_count: languages.length,
    languages,
    design,
    guided_modes: [...LANGUAGE_GUIDED_MODES],
  }
}
