import { basename, dirname } from 'node:path'
import type { AgentKind, MessageRef } from './types.js'
import { findSkillByName, resolveWorkspaceFile } from './skills/scan.js'

const FILE_TOKEN = /(?:^|\s)@([^\s@]+)/g
const SKILL_TOKEN = /(?:^|\s)\/([a-z0-9][a-z0-9-]*)/gi

export interface ParsedCompose {
  text: string
  filePaths: string[]
  skillNames: string[]
}

export function parseComposePrompt(prompt: string): ParsedCompose {
  const filePaths = new Set<string>()
  const skillNames = new Set<string>()

  for (const match of prompt.matchAll(FILE_TOKEN)) {
    const path = match[1]!.replace(/\\/g, '/')
    if (path) filePaths.add(path)
  }
  for (const match of prompt.matchAll(SKILL_TOKEN)) {
    const name = match[1]!.toLowerCase()
    if (name) skillNames.add(name)
  }

  return {
    text: prompt.trim(),
    filePaths: [...filePaths],
    skillNames: [...skillNames],
  }
}

function skillNameFromPath(refPath: string): string | null {
  const norm = refPath.replace(/\\/g, '/')
  if (!norm.toLowerCase().endsWith('/skill.md')) return null
  return basename(dirname(norm))
}

export function resolveComposeRefs(
  agent: AgentKind,
  workspace: string,
  bundledSkillsRoot: string,
  parsed: ParsedCompose,
): MessageRef[] {
  const refs: MessageRef[] = []
  const seenSkills = new Set<string>()

  for (const refPath of parsed.filePaths) {
    const skillFromPath = skillNameFromPath(refPath)
    if (skillFromPath) {
      const skill = findSkillByName(agent, skillFromPath, workspace, bundledSkillsRoot)
      if (skill && !seenSkills.has(skill.name)) {
        seenSkills.add(skill.name)
        refs.push({
          kind: 'skill',
          name: skill.name,
          scope: skill.scope,
          path: skill.path,
        })
        continue
      }
    }
    const absolute = resolveWorkspaceFile(workspace, refPath)
    refs.push({ kind: 'file', path: refPath, absolute_path: absolute })
  }

  for (const name of parsed.skillNames) {
    if (seenSkills.has(name)) continue
    const skill = findSkillByName(agent, name, workspace, bundledSkillsRoot)
    if (!skill) {
      throw new Error(`Skill not found for ${agent}: /${name} — use /skill-name or pick from Skills panel`)
    }
    seenSkills.add(skill.name)
    refs.push({
      kind: 'skill',
      name: skill.name,
      scope: skill.scope,
      path: skill.path,
    })
  }

  return refs
}

export function derivePlanTitle(prompt: string): string {
  const firstLine = prompt.split('\n').find(l => l.trim())?.trim() ?? prompt
  const cleaned = firstLine
    .replace(/(?:^|\s)@[^\s]+/g, '')
    .replace(/(?:^|\s)\/[a-z0-9-]+/gi, '')
    .trim()
  return cleaned.slice(0, 80) || 'plan'
}
