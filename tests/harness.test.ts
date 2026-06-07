import { describe, expect, it } from 'vitest'
import {
  defaultHarness,
  parseHarnessJson,
  parseHarnessRole,
  resolveRoleBinding,
  roleForPhaseId,
} from '../lib/harness.js'
import { normalizeAgentModelFields, resolveJobModel } from '../lib/agent-model.js'
import type { AutocodeConfig } from '../server/types.js'

const config: AutocodeConfig = {
  port: 9480,
  repoRoot: '/tmp',
  concurrency: 1,
  maxRuntimeMinutes: 60,
  agents: {
    claude: {
      command: 'claude',
      args: [],
      defaultModel: 'sonnet',
      models: ['sonnet', 'opus'],
    },
    cursor: { command: 'cursor-agent', args: [], defaultModel: '', models: [] },
    codex: { command: 'codex', args: [], defaultModel: 'o3', models: ['o3'] },
    opencode: { command: 'opencode', args: [], defaultModel: '', models: [] },
  },
}

describe('parseHarnessRole', () => {
  it('accepts aliases', () => {
    expect(parseHarnessRole('planning')).toBe('planner')
    expect(parseHarnessRole('execution')).toBe('implement')
  })

  it('rejects unknown roles', () => {
    expect(() => parseHarnessRole('fast')).toThrow(/Invalid role/)
  })
})

describe('resolveRoleBinding', () => {
  it('resolves model from harness role', () => {
    const harness = defaultHarness()
    const resolved = resolveRoleBinding(harness, 'planner', config, resolveJobModel)
    expect(resolved.agent).toBe('claude')
    expect(resolved.model).toBe('sonnet')
  })

  it('maps phase ids to roles', () => {
    expect(roleForPhaseId('spec')).toBe('planner')
    expect(roleForPhaseId('implement')).toBe('implement')
    expect(roleForPhaseId('qa')).toBe('qa')
  })
})

describe('parseHarnessJson', () => {
  it('requires memory block', () => {
    expect(() => parseHarnessJson({ roles: defaultHarness().roles })).toThrow(/memory/)
  })

  it('round-trips default harness', () => {
    const parsed = parseHarnessJson(defaultHarness())
    expect(parsed.roles.implement.agent).toBe('cursor')
    expect(parsed.roles.qa.agent).toBe('claude')
    expect(parsed.memory.enabled).toBe(true)
  })

  it('migrates legacy verify role to qa', () => {
    const parsed = parseHarnessJson({
      roles: {
        planner: defaultHarness().roles.planner,
        implement: defaultHarness().roles.implement,
        verify: { agent: 'claude', model: 'opus' },
        scrutiny: defaultHarness().roles.scrutiny,
      },
      memory: { enabled: true },
    })
    expect(parsed.roles.qa.model).toBe('opus')
    expect(parsed.roles.test.agent).toBe('claude')
  })
})
