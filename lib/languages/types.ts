import type { WorkflowMode } from '../workflow-modes.js'

export const LANGUAGE_IDS = ['go', 'typescript'] as const
export type LanguageId = (typeof LANGUAGE_IDS)[number]

export interface LanguageCommandSet {
  test: string
  typecheck?: string
  lint?: string
}

/** Bundled language pack — prompts live as separate markdown files under templates/languages/{id}/ */
export interface LanguageDefinition {
  id: LanguageId
  label: string
  /** Every marker must exist in the same directory to claim that root. */
  markers: string[]
  commands: LanguageCommandSet
}

export interface DetectedLanguageRoot {
  lang: LanguageId
  /** Relative path from workspace root; '' means workspace root. */
  root: string
}

export interface WorkspaceLanguageProfile {
  roots: DetectedLanguageRoot[]
  detected_at: string
}

/** Modes that may load per-language markdown from templates/languages/{lang}/{mode}.md */
export const LANGUAGE_GUIDED_MODES = [
  'implement_clean',
  'write_tests',
  'adversarial_qa',
  'diagnose_failure',
] as const satisfies readonly WorkflowMode[]

export type LanguageGuidedMode = (typeof LANGUAGE_GUIDED_MODES)[number]

export function isLanguageGuidedMode(mode: WorkflowMode): mode is LanguageGuidedMode {
  return (LANGUAGE_GUIDED_MODES as readonly WorkflowMode[]).includes(mode)
}
