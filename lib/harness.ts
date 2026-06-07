import type { AgentKind, AgentModelFields } from './types.js'
import type { AutocodeConfig } from '../server/types.js'
import type { WorkflowMode } from './workflow-modes.js'
import { defaultRoleForMode } from './workflow-modes.js'

export const HARNESS_ROLES = ['planner', 'implement', 'test', 'qa', 'scrutiny', 'merge'] as const
export type HarnessRole = (typeof HARNESS_ROLES)[number]

export interface RoleBinding {
  agent: AgentKind
  /** Empty string = agent default / no model flag on CLI */
  model: string
}

export interface WorkspaceHarness {
  roles: Record<HarnessRole, RoleBinding>
  memory: { enabled: boolean }
}

export interface ResolvedHarnessRole {
  role: HarnessRole
  agent: AgentKind
  model: string | null
}

const AGENTS: AgentKind[] = ['claude', 'cursor', 'codex', 'opencode']

export function defaultHarness(): WorkspaceHarness {
  return {
    roles: {
      planner: { agent: 'claude', model: 'sonnet' },
      implement: { agent: 'cursor', model: '' },
      test: { agent: 'claude', model: 'sonnet' },
      qa: { agent: 'claude', model: 'opus' },
      scrutiny: { agent: 'claude', model: 'opus' },
      merge: { agent: 'cursor', model: '' },
    },
    memory: { enabled: true },
  }
}

const ROLE_ALIASES: Record<string, HarnessRole> = {
  planner: 'planner',
  planning: 'planner',
  plan: 'planner',
  implement: 'implement',
  implementation: 'implement',
  execution: 'implement',
  execute: 'implement',
  test: 'test',
  tests: 'test',
  testing: 'test',
  qa: 'qa',
  quality: 'qa',
  verify: 'qa',
  verification: 'qa',
  scrutiny: 'scrutiny',
  review: 'scrutiny',
  diagnose: 'scrutiny',
  merge: 'merge',
  deploy: 'merge',
  pr: 'merge',
}

export function parseHarnessRole(raw: string): HarnessRole {
  const key = raw.trim().toLowerCase()
  const role = ROLE_ALIASES[key]
  if (!role) {
    throw new Error(
      `Invalid role: ${raw} (planner | implement | test | qa | scrutiny | merge)`,
    )
  }
  return role
}

export function roleForPhaseId(
  phaseId: string,
  nodeRole?: HarnessRole,
  nodeMode?: WorkflowMode,
): HarnessRole {
  if (nodeRole) return nodeRole
  if (nodeMode) return defaultRoleForMode(nodeMode)
  if (phaseId === 'spec' || phaseId === 'chat') return 'planner'
  if (phaseId === 'implement') return 'implement'
  if (phaseId === 'test' || phaseId === 'checks') return 'test'
  if (phaseId === 'qa' || phaseId === 'verify') return 'qa'
  if (phaseId === 'scrutiny') return 'scrutiny'
  if (phaseId === 'merge' || phaseId === 'deploy') return 'merge'
  return 'implement'
}

export function parseHarnessJson(raw: unknown): WorkspaceHarness {
  if (!raw || typeof raw !== 'object') {
    throw new Error('harness must be an object')
  }
  const o = raw as Record<string, unknown>
  const rolesRaw = o.roles
  if (!rolesRaw || typeof rolesRaw !== 'object') {
    throw new Error('harness.roles is required')
  }
  const roles = {} as Record<HarnessRole, RoleBinding>
  const defaults = defaultHarness().roles
  const rolesRawMap = rolesRaw as Record<string, unknown>
  for (const role of HARNESS_ROLES) {
    let binding = rolesRawMap[role]
    if (!binding && role === 'qa' && rolesRawMap.verify) {
      binding = rolesRawMap.verify
    }
    if (!binding && role === 'test' && rolesRawMap.verify) {
      binding = { ...(rolesRawMap.verify as object), agent: defaults.test.agent }
    }
    if (!binding || typeof binding !== 'object') {
      roles[role] = { ...defaults[role] }
      continue
    }
    const b = binding as Record<string, unknown>
    const agent = b.agent
    if (typeof agent !== 'string' || !AGENTS.includes(agent as AgentKind)) {
      throw new Error(`harness.roles.${role}.agent invalid`)
    }
    if (b.model != null && typeof b.model !== 'string') {
      throw new Error(`harness.roles.${role}.model must be a string`)
    }
    roles[role] = { agent: agent as AgentKind, model: typeof b.model === 'string' ? b.model : '' }
  }
  const memoryRaw = o.memory
  if (!memoryRaw || typeof memoryRaw !== 'object') {
    throw new Error('harness.memory is required')
  }
  const enabled = (memoryRaw as { enabled?: unknown }).enabled
  if (typeof enabled !== 'boolean') {
    throw new Error('harness.memory.enabled must be boolean')
  }
  return { roles, memory: { enabled } }
}

export function resolveRoleBinding(
  harness: WorkspaceHarness,
  role: HarnessRole,
  config: AutocodeConfig,
  resolveJobModel: (cfg: AgentModelFields, requested?: string) => string | null,
): ResolvedHarnessRole {
  const binding = harness.roles[role]
  const agentCfg = config.agents[binding.agent]
  if (!agentCfg) {
    throw new Error(`Harness role ${role} references unknown agent ${binding.agent}`)
  }
  const model = resolveJobModel(agentCfg, binding.model || undefined)
  return { role, agent: binding.agent, model }
}

export function roleLabel(role: HarnessRole): string {
  const labels: Record<HarnessRole, string> = {
    planner: 'Planner',
    implement: 'Implement',
    test: 'Test',
    qa: 'QA',
    scrutiny: 'Scrutiny',
    merge: 'Merge',
  }
  return labels[role]
}

export function roleDescription(role: HarnessRole): string {
  const descriptions: Record<HarnessRole, string> = {
    planner: 'Plan, spec, tasks — chat conductor',
    implement: 'Clean-code implementation (Minions implement node)',
    test: 'Write/run tests — shift-left before CI',
    qa: 'Adversarial review — refuter agent',
    scrutiny: 'Diagnose failures — recovery planning',
    merge: 'PR summary, git hygiene, merge readiness',
  }
  return descriptions[role]
}
