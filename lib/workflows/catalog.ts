import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import yaml from 'js-yaml'
import type { ExecutionConfig } from '../../server/types.js'
import { validateWorkflow } from '../../server/workflow.js'

export interface WorkflowCatalogEntry {
  id: string
  title: string
  description: string
  file: string
  source: 'bundled' | 'workspace'
  default?: boolean
}

export interface WorkflowCatalog {
  version: number
  default_id: string
  workflows: WorkflowCatalogEntry[]
}

interface CatalogYaml {
  version?: number
  default?: string
  workflows?: Record<
    string,
    {
      title: string
      description: string
      file: string
    }
  >
}

function parseCatalogFile(path: string, source: 'bundled' | 'workspace'): WorkflowCatalogEntry[] {
  if (!existsSync(path)) return []
  const raw = yaml.load(readFileSync(path, 'utf8')) as CatalogYaml
  const workflows = raw.workflows ?? {}
  return Object.entries(workflows).map(([id, entry]) => ({
    id,
    title: entry.title,
    description: entry.description,
    file: entry.file,
    source,
  }))
}

export function bundledWorkflowsDir(templatesRoot: string): string {
  return join(templatesRoot, 'workflows')
}

export function workspaceWorkflowsDir(workspaceFolder: string): string {
  return join(workspaceFolder, 'autocode', 'workflows')
}

/** Merge bundled + workspace catalogs; workspace ids must not collide with bundled. */
export function loadWorkflowCatalog(
  templatesRoot: string,
  workspaceFolder: string | null,
): WorkflowCatalog {
  const bundledDir = bundledWorkflowsDir(templatesRoot)
  const bundledCatalogPath = join(bundledDir, 'catalog.yaml')
  if (!existsSync(bundledCatalogPath)) {
    throw new Error(`Missing workflow catalog: ${bundledCatalogPath}`)
  }

  const bundledRaw = yaml.load(readFileSync(bundledCatalogPath, 'utf8')) as CatalogYaml
  const defaultId = bundledRaw.default?.trim() || 'ship-default'

  const bundled = parseCatalogFile(bundledCatalogPath, 'bundled')
  const bundledIds = new Set(bundled.map(w => w.id))

  let workspaceEntries: WorkflowCatalogEntry[] = []
  if (workspaceFolder) {
    const wsCatalog = join(workspaceWorkflowsDir(workspaceFolder), 'catalog.yaml')
    workspaceEntries = parseCatalogFile(wsCatalog, 'workspace')
    for (const w of workspaceEntries) {
      if (bundledIds.has(w.id)) {
        throw new Error(`Workspace workflow id collides with bundled: ${w.id}`)
      }
    }
  }

  const workflows = [...bundled, ...workspaceEntries].map(w => ({
    ...w,
    default: w.id === defaultId,
  }))

  if (!workflows.some(w => w.id === defaultId)) {
    throw new Error(`Default workflow not in catalog: ${defaultId}`)
  }

  return {
    version: bundledRaw.version ?? 1,
    default_id: defaultId,
    workflows,
  }
}

function resolveWorkflowFile(
  templatesRoot: string,
  workspaceFolder: string | null,
  entry: WorkflowCatalogEntry,
): string {
  if (entry.source === 'workspace') {
    if (!workspaceFolder) throw new Error('Workspace workflow requires active workspace')
    return join(workspaceWorkflowsDir(workspaceFolder), entry.file)
  }
  return join(bundledWorkflowsDir(templatesRoot), entry.file)
}

export function loadWorkflowExecution(
  templatesRoot: string,
  workspaceFolder: string | null,
  workflowId: string,
): ExecutionConfig {
  const catalog = loadWorkflowCatalog(templatesRoot, workspaceFolder)
  const entry = catalog.workflows.find(w => w.id === workflowId)
  if (!entry) {
    throw new Error(
      `Unknown workflow: ${workflowId} (available: ${catalog.workflows.map(w => w.id).join(', ')})`,
    )
  }
  const filePath = resolveWorkflowFile(templatesRoot, workspaceFolder, entry)
  if (!existsSync(filePath)) {
    throw new Error(`Workflow file missing: ${filePath}`)
  }
  const execution = yaml.load(readFileSync(filePath, 'utf8')) as ExecutionConfig
  const errors = validateWorkflow(execution.workflow)
  if (errors.length) {
    throw new Error(`Invalid workflow ${workflowId}: ${errors.join('; ')}`)
  }
  return execution
}

export function defaultWorkflowId(templatesRoot: string, workspaceFolder: string | null): string {
  return loadWorkflowCatalog(templatesRoot, workspaceFolder).default_id
}

/** Workspace-only workflow yaml files not listed in catalog (discovery helper). */
export function listWorkspaceWorkflowFiles(workspaceFolder: string): string[] {
  const dir = workspaceWorkflowsDir(workspaceFolder)
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter(f => f.endsWith('.yaml') && f !== 'catalog.yaml')
}
