import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { AgentKind } from '../types.js'
import { agentSkillRoots } from './registry.js'
import { parseSkillMarkdown } from './parse.js'
import type { SkillScope, SkillSummary } from './types.js'

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next'])

function walkSkillDirs(root: string, out: string[]): void {
  if (!existsSync(root)) return
  const skillPath = join(root, 'SKILL.md')
  if (existsSync(skillPath)) {
    out.push(skillPath)
    return
  }
  let entries: { name: string; isDirectory: () => boolean }[]
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (SKIP_DIRS.has(entry.name)) continue
    walkSkillDirs(join(root, entry.name), out)
  }
}

function loadSkillFile(
  skillPath: string,
  agent: AgentKind,
  scope: SkillScope,
): SkillSummary | null {
  try {
    const raw = readFileSync(skillPath, 'utf8')
    const folderName = basename(dirname(skillPath))
    const { meta } = parseSkillMarkdown(raw, folderName)
    if (!meta.name) return null
    return {
      name: meta.name,
      description: meta.description,
      scope,
      agent,
      path: skillPath,
      explicit_only: meta.explicit_only,
    }
  } catch {
    return null
  }
}

function scanRoots(roots: string[], agent: AgentKind, scope: SkillScope): SkillSummary[] {
  const paths: string[] = []
  for (const root of roots) {
    walkSkillDirs(root, paths)
  }
  const byName = new Map<string, SkillSummary>()
  for (const skillPath of paths) {
    const skill = loadSkillFile(skillPath, agent, scope)
    if (!skill) continue
    byName.set(skill.name, skill)
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function scanBundledSkills(bundledRoot: string, agent: AgentKind): SkillSummary[] {
  return scanRoots([bundledRoot], agent, 'bundled')
}

export function scanAgentSkills(
  agent: AgentKind,
  workspace: string | null,
  bundledRoot: string,
): { global: SkillSummary[]; project: SkillSummary[]; bundled: SkillSummary[] } {
  const roots = agentSkillRoots(agent)
  const global = scanRoots(roots.global, agent, 'global')
  const project =
    workspace != null
      ? scanRoots(
          roots.project.map(r => join(workspace, r)),
          agent,
          'project',
        )
      : []
  const bundled = scanBundledSkills(bundledRoot, agent)
  return { global, project, bundled }
}

export function findSkillByName(
  agent: AgentKind,
  name: string,
  workspace: string | null,
  bundledRoot: string,
): SkillSummary | null {
  const all = scanAgentSkills(agent, workspace, bundledRoot)
  const match =
    all.project.find(s => s.name === name) ??
    all.bundled.find(s => s.name === name) ??
    all.global.find(s => s.name === name)
  return match ?? null
}

export function readSkillBody(skillPath: string): string {
  const raw = readFileSync(skillPath, 'utf8')
  const folderName = basename(dirname(skillPath))
  return parseSkillMarkdown(raw, folderName).body
}

export function isPathInside(child: string, parent: string): boolean {
  const resolvedChild = resolve(child)
  const resolvedParent = resolve(parent)
  return resolvedChild === resolvedParent || resolvedChild.startsWith(resolvedParent + '\\') || resolvedChild.startsWith(resolvedParent + '/')
}

export function resolveWorkspaceFile(workspace: string, refPath: string): string {
  const absolute = resolve(workspace, refPath.replace(/\\/g, '/'))
  if (!isPathInside(absolute, workspace)) {
    throw new Error(`File path escapes workspace: ${refPath}`)
  }
  if (!existsSync(absolute)) {
    throw new Error(`File not found: ${refPath}`)
  }
  if (!statSync(absolute).isFile()) {
    throw new Error(`Not a file: ${refPath}`)
  }
  return absolute
}
