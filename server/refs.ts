import { readFileSync } from 'node:fs'
import type { MessageEntry, MessageRef } from './types.js'
import { readSkillBody } from './skills/scan.js'

const FILE_EXCERPT_MAX = 8000
const SKILL_BODY_MAX = 12000

export function formatRefsBlock(refs: MessageRef[]): string {
  if (!refs.length) return ''
  const parts: string[] = ['## Referenced context', '']

  for (const ref of refs) {
    if (ref.kind === 'file') {
      let content: string
      try {
        content = readFileSync(ref.absolute_path, 'utf8')
      } catch (err) {
        throw new Error(`Could not read ${ref.path}: ${err instanceof Error ? err.message : String(err)}`)
      }
      if (content.length > FILE_EXCERPT_MAX) {
        content = `${content.slice(0, FILE_EXCERPT_MAX)}\n… [truncated]`
      }
      parts.push(`### File: ${ref.path}`, '```', content, '```', '')
    } else {
      let body: string
      try {
        body = readSkillBody(ref.path)
      } catch (err) {
        throw new Error(`Could not read skill ${ref.name}: ${err instanceof Error ? err.message : String(err)}`)
      }
      if (body.length > SKILL_BODY_MAX) {
        body = `${body.slice(0, SKILL_BODY_MAX)}\n… [truncated]`
      }
      parts.push(`### Skill: /${ref.name} (${ref.scope})`, body, '')
    }
  }

  return parts.join('\n')
}

export function collectRefsFromMessages(messages: MessageEntry[]): MessageRef[] {
  const out: MessageRef[] = []
  for (const msg of messages) {
    if (msg.role !== 'user' || !msg.refs?.length) continue
    out.push(...msg.refs)
  }
  return out
}
