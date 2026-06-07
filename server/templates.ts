import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import type { ExecutionConfig } from './types.js'
import { resolveUiRoot } from './paths.js'
import {
  defaultWorkflowId,
  loadWorkflowCatalog,
  loadWorkflowExecution,
  type WorkflowCatalog,
} from '../lib/workflows/catalog.js'

const uiRoot = resolveUiRoot(dirname(fileURLToPath(import.meta.url)))
const templatesRoot = join(uiRoot, 'templates')

export function getTemplatesRoot(): string {
  return templatesRoot
}

export function loadTemplate(name: string): string {
  return readFileSync(join(templatesRoot, name), 'utf8')
}

export function fillTemplate(raw: string, vars: Record<string, string>): string {
  let out = raw
  for (const [key, value] of Object.entries(vars)) {
    out = out.replaceAll(`{{${key}}}`, value)
  }
  return out
}

export function listWorkflowTemplates(workspaceFolder: string | null): WorkflowCatalog {
  return loadWorkflowCatalog(templatesRoot, workspaceFolder)
}

export function loadWorkflowTemplate(
  workflowId: string,
  workspaceFolder: string | null,
): ExecutionConfig {
  return loadWorkflowExecution(templatesRoot, workspaceFolder, workflowId)
}

export function defaultExecutionYaml(workspaceFolder: string | null = null): ExecutionConfig {
  const id = defaultWorkflowId(templatesRoot, workspaceFolder)
  return loadWorkflowExecution(templatesRoot, workspaceFolder, id)
}

/** @deprecated use defaultExecutionYaml — loads legacy templates/execution.yaml */
export function legacyExecutionYaml(): ExecutionConfig {
  const raw = loadTemplate('execution.yaml')
  return yaml.load(raw) as ExecutionConfig
}
