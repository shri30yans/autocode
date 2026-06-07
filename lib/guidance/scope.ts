import type { DetectedLanguageRoot } from '../languages/types.js'

/** Paths mentioned in design.md — used to limit which language blocks are injected. */
export function pathScopeFromDesign(designMd: string): string[] | null {
  const scopes = new Set<string>()
  const patterns = [
    /\b(platform\/|web\/|harness\/|devtools\/|src\/|app\/|cmd\/|internal\/)[^\s)\]`"']*/g,
    /`([a-zA-Z0-9_./-]+\/)[^`]*`/g,
  ]
  for (const pattern of patterns) {
    for (const match of designMd.matchAll(pattern)) {
      const raw = match[1] ?? match[0]
      const top = raw.split('/').slice(0, 1).join('/') + (raw.includes('/') ? '/' : '')
      if (top.length > 1) scopes.add(top)
    }
  }
  if (!scopes.size) return null
  return [...scopes].sort()
}

export function rootMatchesScope(root: DetectedLanguageRoot, scope: string[]): boolean {
  if (!scope.length) return true
  const prefix = root.root ? `${root.root}/` : ''
  return scope.some(s => {
    const norm = s.endsWith('/') ? s : `${s}/`
    return norm.startsWith(prefix) || prefix.startsWith(norm) || root.root === s.replace(/\/$/, '')
  })
}
