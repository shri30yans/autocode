import { describe, expect, it } from 'vitest'
import { buildSpawnArgs } from '../server/cli/prompt.js'
import { parseNpmCmdShim } from '../server/cli/platform/windows.js'
import type { AgentConfig } from '../server/types.js'

const codexCmdSample = `@ECHO off
SETLOCAL
CALL :find_dp0
endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*
`

describe('parseNpmCmdShim', () => {
  it('parses when cmd file exists', () => {
    const fs = require('node:fs') as typeof import('node:fs')
    const os = require('node:os') as typeof import('node:os')
    const path = require('node:path') as typeof import('node:path')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autocode-shim-'))
    const cmdPath = path.join(dir, 'codex.cmd')
    fs.writeFileSync(cmdPath, codexCmdSample.replace(/\\\\/g, '\\'), 'utf8')
    const parsed = parseNpmCmdShim(cmdPath)
    expect(parsed?.command).toBe(process.execPath)
    expect(parsed?.prefixArgs[0]).toBe(
      path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'),
    )
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('buildSpawnArgs', () => {
  it('routes codex prompts to stdin', () => {
    const cfg: AgentConfig = {
      command: 'codex',
      args: ['exec', '--skip-git-repo-check'],
      promptViaStdin: true,
      defaultModel: '',
      models: [],
    }
    const built = buildSpawnArgs(cfg, 'hello')
    expect(built.stdinPrompt).toBe('hello')
    expect(built.args).toEqual(['exec', '--skip-git-repo-check'])
  })

  it('routes claude prompts as final arg', () => {
    const cfg: AgentConfig = {
      command: 'claude',
      args: ['-p', '--output-format', 'text'],
      promptAsArg: true,
      defaultModel: '',
      models: [],
    }
    const built = buildSpawnArgs(cfg, '# heading\nbody')
    expect(built.stdinPrompt).toBeNull()
    expect(built.args.at(-1)).toBe('# heading\nbody')
  })
})
