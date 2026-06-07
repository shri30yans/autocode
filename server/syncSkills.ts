import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { AgentKind } from './types.js'
import { agentSkillRoots } from './skills/registry.js'

const ALL_AGENTS: AgentKind[] = ['claude', 'cursor', 'codex', 'opencode']

export function projectSkillRoots(workspace: string): string[] {
  const roots = new Set<string>()
  for (const agent of ALL_AGENTS) {
    for (const rel of agentSkillRoots(agent).project) {
      roots.add(join(workspace, rel))
    }
  }
  return [...roots].sort()
}

/** Copy bundled Autocode skills into every agent project skill directory. */
export function syncBundledSkillsToWorkspace(workspace: string, bundledRoot: string): string[] {
  if (!existsSync(bundledRoot)) return []

  const synced: string[] = []
  for (const entry of readdirSync(bundledRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const src = join(bundledRoot, entry.name, 'SKILL.md')
    if (!existsSync(src)) continue

    for (const destRoot of projectSkillRoots(workspace)) {
      const destDir = join(destRoot, entry.name)
      mkdirSync(destDir, { recursive: true })
      cpSync(src, join(destDir, 'SKILL.md'))
      synced.push(destDir)
    }
  }
  return synced
}
