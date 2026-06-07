import { describe, expect, it } from 'vitest'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveUiRoot } from '../server/paths.js'
import {
  defaultWorkflowId,
  loadWorkflowCatalog,
  loadWorkflowExecution,
} from '../lib/workflows/catalog.js'

const uiRoot = resolveUiRoot(dirname(fileURLToPath(import.meta.url)))
const templatesRoot = join(uiRoot, 'templates')

describe('workflow catalog', () => {
  it('lists prebuilt workflows from templates/workflows/catalog.yaml', () => {
    const catalog = loadWorkflowCatalog(templatesRoot, null)
    expect(catalog.default_id).toBe('ship-default')
    expect(catalog.workflows.map(w => w.id)).toEqual(
      expect.arrayContaining(['ship-default', 'quick-fix', 'qa-review', 'plan-only']),
    )
  })

  it('loads ship-default execution graph', () => {
    const execution = loadWorkflowExecution(templatesRoot, null, 'ship-default')
    expect(execution.workflow.entry).toBe('spec')
    expect(execution.workflow.nodes.some(n => n.type === 'loop')).toBe(true)
  })

  it('quick-fix starts at loop not spec', () => {
    const execution = loadWorkflowExecution(templatesRoot, null, 'quick-fix')
    expect(execution.workflow.entry).toBe('fix_loop')
  })

  it('defaultWorkflowId matches catalog', () => {
    expect(defaultWorkflowId(templatesRoot, null)).toBe('ship-default')
  })
})
