import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { LANGUAGE_DEFINITIONS } from './registry.js'
import type { DetectedLanguageRoot, WorkspaceLanguageProfile } from './types.js'

const MAX_SCAN_DEPTH = 4

function listScanDirs(workspace: string): string[] {
  const dirs: string[] = []
  function walk(absDir: string, depth: number): void {
    if (depth > MAX_SCAN_DEPTH) return
    dirs.push(absDir)
    let entries: string[]
    try {
      entries = readdirSync(absDir)
    } catch {
      return
    }
    for (const name of entries) {
      if (name === 'node_modules' || name === '.git' || name === 'vendor') continue
      const child = join(absDir, name)
      try {
        if (statSync(child).isDirectory()) walk(child, depth + 1)
      } catch {
        /* skip unreadable */
      }
    }
  }
  walk(workspace, 0)
  return dirs
}

function dirHasMarkers(absDir: string, markers: string[]): boolean {
  return markers.every(m => existsSync(join(absDir, m)))
}

function toRelativeRoot(workspace: string, absDir: string): string {
  const rel = relative(workspace, absDir)
  if (!rel || rel === '.') return ''
  return rel.replace(/\\/g, '/')
}

export function detectLanguageRoots(workspace: string): DetectedLanguageRoot[] {
  const found: DetectedLanguageRoot[] = []
  const seen = new Set<string>()

  for (const dir of listScanDirs(workspace)) {
    for (const def of LANGUAGE_DEFINITIONS) {
      if (!dirHasMarkers(dir, def.markers)) continue
      const root = toRelativeRoot(workspace, dir)
      const key = `${def.id}:${root}`
      if (seen.has(key)) continue
      seen.add(key)
      found.push({ lang: def.id, root })
    }
  }

  return found.sort((a, b) => a.lang.localeCompare(b.lang) || a.root.localeCompare(b.root))
}

export function detectWorkspaceLanguageProfile(workspace: string): WorkspaceLanguageProfile {
  return {
    roots: detectLanguageRoots(workspace),
    detected_at: new Date().toISOString(),
  }
}
