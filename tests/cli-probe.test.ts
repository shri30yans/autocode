import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { probeAgent } from '../server/runner.js'
import type { AgentKind, AutocodeConfig } from '../server/types.js'

const uiRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const configPath = join(uiRoot, 'config.json')
const examplePath = join(uiRoot, 'config.example.json')
const raw = readFileSync(existsSync(configPath) ? configPath : examplePath, 'utf8')
const config = JSON.parse(raw) as AutocodeConfig

const AGENTS: AgentKind[] = ['codex', 'claude', 'cursor', 'opencode']

describe('CLI probe', () => {
  it.each(AGENTS)('probes %s when on PATH', async kind => {
    const result = await probeAgent(kind, config.agents[kind])
    if (!result.installed) {
      expect(result.error).toMatch(/not found/i)
      return
    }
    expect(result.installed).toBe(true)
    expect(result.command).toBe(config.agents[kind].command)
  })
})
