import { describe, expect, it } from 'vitest'
import { agentPromptFilename, resolveAgentPromptFile } from '../server/agentPrompts.js'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

describe('agentPrompts', () => {
  it('maps claude to CLAUDE.md and others to AGENTS.md', () => {
    expect(agentPromptFilename('claude')).toBe('CLAUDE.md')
    expect(agentPromptFilename('cursor')).toBe('AGENTS.md')
    expect(agentPromptFilename('codex')).toBe('AGENTS.md')
    expect(agentPromptFilename('opencode')).toBe('AGENTS.md')
  })

  it('detects existing prompt file in workspace', () => {
    const ws = mkdtempSync(join(tmpdir(), 'autocode-prompts-'))
    writeFileSync(join(ws, 'CLAUDE.md'), '# Claude\n', 'utf8')
    const info = resolveAgentPromptFile(ws, 'claude')
    expect(info.exists).toBe(true)
    expect(info.filename).toBe('CLAUDE.md')
  })
})
