import { describe, expect, it } from 'vitest'
import { defaultExecutionYaml } from '../server/templates.js'
import {
  normalizeExecution,
  resolveNextAfterAgentComplete,
  resolveRunnableAgent,
  validateWorkflow,
} from '../server/workflow.js'

describe('workflow', () => {
  it('default template is Minions-style blueprint with check node', () => {
    const execution = defaultExecutionYaml()
    expect(execution.workflow.entry).toBe('spec')
    expect(execution.workflow.nodes.some(n => n.type === 'loop')).toBe(true)
    expect(execution.workflow.nodes.some(n => n.type === 'check')).toBe(true)
    expect(execution.workflow.nodes.some(n => n.type === 'agent' && n.mode === 'implement_clean')).toBe(
      true,
    )
    expect(validateWorkflow(execution.workflow)).toEqual([])
  })

  it('migrates legacy phases yaml', () => {
    const migrated = normalizeExecution({
      auto_advance: true,
      stuck_policy: 'scrutiny',
      scrutiny: { agent: 'claude', trigger: 'on_failure' },
      phases: [
        { id: 'spec', title: 'Specification', agent: 'claude', status: 'pending' },
        { id: 'implement', title: 'Implementation', agent: 'cursor', status: 'pending' },
      ],
    })
    expect(migrated.workflow.nodes).toHaveLength(2)
    expect(migrated.workflow.entry).toBe('spec')
  })

  it('resolves loop entry to first body step', () => {
    const execution = defaultExecutionYaml()
    const runnable = resolveRunnableAgent(execution.workflow, 'ship_loop')
    expect(runnable.agentNodeId).toBe('implement')
  })

  it('loops back to implement when tasks remain incomplete after QA', () => {
    const execution = defaultExecutionYaml()
    const tasks = '# Tasks\n\n- [ ] ship feature\n'
    const next = resolveNextAfterAgentComplete(execution.workflow, 'qa', tasks)
    expect(next).toBe('implement')
  })

  it('exits loop to merge when tasks complete after QA', () => {
    const execution = defaultExecutionYaml()
    const tasks = '# Tasks\n\n- [x] ship feature\n'
    const next = resolveNextAfterAgentComplete(execution.workflow, 'qa', tasks)
    expect(next).toBe('merge')
  })
})
