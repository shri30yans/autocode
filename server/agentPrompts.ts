import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { AgentKind } from './types.js'

export interface AgentPromptFile {
  agent: AgentKind
  filename: string
  absolute_path: string
  exists: boolean
}

/** Workspace-root instruction file each agent CLI reads automatically. */
export function agentPromptFilename(agent: AgentKind): string {
  return agent === 'claude' ? 'CLAUDE.md' : 'AGENTS.md'
}

export function resolveAgentPromptFile(workspace: string, agent: AgentKind): AgentPromptFile {
  const filename = agentPromptFilename(agent)
  const absolute_path = join(workspace, filename)
  return {
    agent,
    filename,
    absolute_path,
    exists: existsSync(absolute_path),
  }
}
