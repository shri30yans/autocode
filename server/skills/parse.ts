export interface SkillFrontmatter {
  name: string
  description: string
  explicit_only: boolean
}

export function parseSkillMarkdown(raw: string, fallbackName: string): { meta: SkillFrontmatter; body: string } {
  const trimmed = raw.trimStart()
  if (!trimmed.startsWith('---')) {
    return {
      meta: { name: fallbackName, description: '', explicit_only: false },
      body: raw,
    }
  }
  const end = trimmed.indexOf('---', 3)
  if (end === -1) {
    return {
      meta: { name: fallbackName, description: '', explicit_only: false },
      body: raw,
    }
  }
  const front = trimmed.slice(3, end).trim()
  const body = trimmed.slice(end + 3).trim()
  const meta: SkillFrontmatter = {
    name: fallbackName,
    description: '',
    explicit_only: false,
  }
  for (const line of front.split('\n')) {
    const m = line.match(/^([a-z0-9_-]+):\s*(.*)$/i)
    if (!m) continue
    const key = m[1]!.toLowerCase()
    const value = m[2]!.trim()
    if (key === 'name') meta.name = value
    if (key === 'description') meta.description = value
    if (key === 'disable-model-invocation') meta.explicit_only = value === 'true'
  }
  return { meta, body }
}
