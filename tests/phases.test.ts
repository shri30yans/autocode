import { describe, expect, it } from 'vitest'
import { defaultExecutionYaml } from '../server/templates.js'

describe('defaultExecutionYaml', () => {
  it('has Minions-style blueprint nodes', () => {
    const execution = defaultExecutionYaml()
    const agents = execution.workflow.nodes.filter(n => n.type === 'agent')
    const checks = execution.workflow.nodes.filter(n => n.type === 'check')
    expect(agents.length).toBeGreaterThanOrEqual(4)
    expect(checks).toHaveLength(1)
    expect(agents.some(n => n.id === 'implement' && n.mode === 'implement_clean')).toBe(true)
    expect(agents.some(n => n.id === 'qa' && n.mode === 'adversarial_qa')).toBe(true)
  })
})
