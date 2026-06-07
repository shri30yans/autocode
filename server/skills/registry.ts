import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentKind } from '../types.js'
import type { SkillScope } from './types.js'

export interface SkillRootSet {
  global: string[]
  project: string[]
}

export function agentSkillRoots(agent: AgentKind): SkillRootSet {
  const home = homedir()
  switch (agent) {
    case 'cursor':
      return {
        global: [join(home, '.cursor', 'skills'), join(home, '.agents', 'skills')],
        project: ['.cursor/skills', '.agents/skills'],
      }
    case 'codex':
      return {
        global: [join(home, '.codex', 'skills')],
        project: ['.codex/skills'],
      }
    case 'claude':
      return {
        global: [join(home, '.claude', 'skills')],
        project: ['.claude/skills'],
      }
    case 'opencode':
      return {
        global: [join(home, '.config', 'opencode', 'skills')],
        project: ['.agents/skills'],
      }
  }
}

export function scopeBasePath(scope: SkillScope, workspace: string | null, bundledRoot: string): string | null {
  if (scope === 'bundled') return bundledRoot
  if (scope === 'global') return homedir()
  return workspace
}
