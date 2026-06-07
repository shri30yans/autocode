import { existsSync, readdirSync } from 'node:fs'
import { basename, join, relative } from 'node:path'

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.analysis',
])

const indexCache = new Map<string, string[]>()

function shouldSkipDir(workspace: string, full: string, name: string): boolean {
  if (SKIP_DIRS.has(name)) return true
  if (name === 'autocode') {
    const rel = relative(workspace, full).replace(/\\/g, '/')
    if (rel === 'autocode' || rel.startsWith('autocode/')) return true
  }
  return false
}

function listWorkspaceFiles(workspace: string): string[] {
  const cached = indexCache.get(workspace)
  if (cached) return cached

  const files: string[] = []

  function walk(dir: string): void {
    let entries: { name: string; isDirectory: () => boolean; isFile: () => boolean }[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (shouldSkipDir(workspace, full, entry.name)) continue
        walk(full)
        continue
      }
      if (!entry.isFile()) continue
      files.push(relative(workspace, full).replace(/\\/g, '/'))
    }
  }

  if (!existsSync(workspace)) return []
  walk(workspace)
  indexCache.set(workspace, files)
  return files
}

function rankPath(path: string, q: string): number {
  const depth = path.split('/').length - 1
  if (!q) return depth * 1000 + path.length

  const lower = path.toLowerCase()
  const base = basename(path).toLowerCase()
  let score = depth * 10 + path.length * 0.01

  if (base === q) score -= 10_000
  else if (base.startsWith(q)) score -= 5_000
  else if (base.includes(q)) score -= 1_000
  else if (lower.includes(q)) score -= 100

  return score
}

export function clearWorkspaceFileIndex(workspace?: string): void {
  if (workspace) indexCache.delete(workspace)
  else indexCache.clear()
}

export function searchWorkspaceFiles(workspace: string, query: string, limit = 30): string[] {
  const q = query.trim().toLowerCase()
  const files = listWorkspaceFiles(workspace)
  const matches = q ? files.filter(rel => rel.toLowerCase().includes(q)) : files

  return matches
    .slice()
    .sort((a, b) => rankPath(a, q) - rankPath(b, q))
    .slice(0, limit)
}
