import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WorkflowMode } from '../workflow-modes.js'
import type { LanguageId } from './types.js'
import { isLanguageGuidedMode } from './types.js'

export type PromptSource = 'workspace' | 'bundled'

export interface ResolvedPromptFile {
  absolute_path: string
  relative_label: string
  source: PromptSource
  exists: boolean
}

export function workspaceLanguagePromptPath(
  workspaceFolder: string,
  lang: LanguageId,
  mode: WorkflowMode,
): string {
  return join(workspaceFolder, 'autocode', 'languages', lang, `${mode}.md`)
}

export function bundledLanguagePromptPath(
  templatesRoot: string,
  lang: LanguageId,
  mode: WorkflowMode,
): string {
  return join(templatesRoot, 'languages', lang, `${mode}.md`)
}

export function resolveLanguagePromptFile(
  templatesRoot: string,
  workspaceFolder: string,
  lang: LanguageId,
  mode: WorkflowMode,
): ResolvedPromptFile {
  const workspacePath = workspaceLanguagePromptPath(workspaceFolder, lang, mode)
  if (existsSync(workspacePath)) {
    return {
      absolute_path: workspacePath,
      relative_label: `autocode/languages/${lang}/${mode}.md`,
      source: 'workspace',
      exists: true,
    }
  }
  const bundledPath = bundledLanguagePromptPath(templatesRoot, lang, mode)
  return {
    absolute_path: bundledPath,
    relative_label: `languages/${lang}/${mode}.md`,
    source: 'bundled',
    exists: existsSync(bundledPath),
  }
}

export function workspaceDesignPromptPath(workspaceFolder: string, designId: string): string {
  return join(workspaceFolder, 'autocode', 'design', designId, 'ui.md')
}

export function bundledDesignPromptPath(templatesRoot: string, designId: string): string {
  return join(templatesRoot, 'design', designId, 'ui.md')
}

export function resolveDesignPromptFile(
  templatesRoot: string,
  workspaceFolder: string,
  designId: string,
): ResolvedPromptFile {
  const workspacePath = workspaceDesignPromptPath(workspaceFolder, designId)
  if (existsSync(workspacePath)) {
    return {
      absolute_path: workspacePath,
      relative_label: `autocode/design/${designId}/ui.md`,
      source: 'workspace',
      exists: true,
    }
  }
  const bundledPath = bundledDesignPromptPath(templatesRoot, designId)
  return {
    absolute_path: bundledPath,
    relative_label: `design/${designId}/ui.md`,
    source: 'bundled',
    exists: existsSync(bundledPath),
  }
}

export function loadLanguageModePrompt(
  templatesRoot: string,
  workspaceFolder: string,
  lang: LanguageId,
  mode: WorkflowMode,
  vars: { root: string; rootLabel: string },
): string | null {
  if (!isLanguageGuidedMode(mode)) return null
  const resolved = resolveLanguagePromptFile(templatesRoot, workspaceFolder, lang, mode)
  if (!resolved.exists) return null
  return fillPromptVars(readFileSync(resolved.absolute_path, 'utf8'), vars)
}

export function fillPromptVars(
  raw: string,
  vars: { root: string; rootLabel: string },
): string {
  const rootPath = vars.root || '.'
  const rootCd = vars.root ? `cd ${vars.root} && ` : ''
  return raw
    .replaceAll('{root}', rootPath)
    .replaceAll('{root_label}', vars.rootLabel)
    .replaceAll('{root_cd}', rootCd)
}

export function fillCommandTemplate(template: string, root: string): string {
  const rootPath = root || '.'
  const rootCd = root ? `cd ${root} && ` : ''
  return template.replaceAll('{root}', rootPath).replaceAll('{root_cd}', rootCd)
}

export function languagePromptPath(
  templatesRoot: string,
  lang: LanguageId,
  mode: WorkflowMode,
): string {
  return bundledLanguagePromptPath(templatesRoot, lang, mode)
}
