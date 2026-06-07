import type { AgentKind } from '../types.js'

export type SkillScope = 'global' | 'project' | 'bundled'

export interface SkillSummary {
  name: string
  description: string
  scope: SkillScope
  agent: AgentKind
  path: string
  explicit_only: boolean
}

export interface SkillDetail extends SkillSummary {
  body: string
}

export interface SkillsPayload {
  agent: AgentKind
  global: SkillSummary[]
  project: SkillSummary[]
  bundled: SkillSummary[]
}
