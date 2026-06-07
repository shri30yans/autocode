import type { AgentKind, MessageRef } from './types.js'
import { findSkillByName } from './skills/scan.js'
import { formatRefsBlock } from './refs.js'

export const AUTOCODE_PLANNER_SKILL = 'autocode-planner'

export function formatAutocodeSessionHeader(
  workspaceFolder: string,
  planFolder: string,
  title: string,
  planId: string,
): string {
  return [
    '# Autocode session',
    '',
    `Working directory: ${workspaceFolder}`,
    `Plan folder: ${planFolder}`,
    `Plan id: ${planId}`,
    `Title: ${title}`,
  ].join('\n')
}

/** Inlined every Autocode chat turn — same as /autocode-planner. */
export function formatAutocodePlannerSkill(
  agent: AgentKind,
  workspace: string,
  bundledSkillsRoot: string,
): string | null {
  const skill = findSkillByName(agent, AUTOCODE_PLANNER_SKILL, workspace, bundledSkillsRoot)
  if (!skill) return null
  const ref: MessageRef = {
    kind: 'skill',
    name: skill.name,
    scope: skill.scope,
    path: skill.path,
  }
  return formatRefsBlock([ref])
}
