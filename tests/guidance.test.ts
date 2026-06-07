import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { detectLanguageRoots } from '../lib/languages/detect.js'
import { loadLanguageModePrompt } from '../lib/languages/load.js'
import { composeAgentGuidance } from '../lib/guidance/compose.js'
import { buildWorkspaceStackProfile } from '../lib/guidance/profile.js'
import { resolveUiRoot } from '../server/paths.js'

const uiRoot = resolveUiRoot(dirname(fileURLToPath(import.meta.url)))
const templatesRoot = join(uiRoot, 'templates')

describe('language detection', () => {
  it('detects go and typescript roots in a polyglot tree', () => {
    const ws = mkdtempSync(join(tmpdir(), 'autocode-lang-'))
    mkdirSync(join(ws, 'platform'), { recursive: true })
    writeFileSync(join(ws, 'platform', 'go.mod'), 'module example.com/platform\n', 'utf8')
    mkdirSync(join(ws, 'web'), { recursive: true })
    writeFileSync(join(ws, 'web', 'package.json'), '{}', 'utf8')
    writeFileSync(join(ws, 'web', 'tsconfig.json'), '{}', 'utf8')

    const roots = detectLanguageRoots(ws)
    expect(roots).toContainEqual({ lang: 'go', root: 'platform' })
    expect(roots).toContainEqual({ lang: 'typescript', root: 'web' })

    rmSync(ws, { recursive: true, force: true })
  })
})

describe('language prompt files', () => {
  it('loads separate markdown per language and mode', () => {
    const ws = mkdtempSync(join(tmpdir(), 'autocode-load-'))
    const go = loadLanguageModePrompt(templatesRoot, ws, 'go', 'implement_clean', {
      root: 'platform',
      rootLabel: 'platform',
    })
    expect(go).toContain('Go — implement')
    expect(go).toContain('platform')
    rmSync(ws, { recursive: true, force: true })
  })
})

describe('composeAgentGuidance', () => {
  it('composes mode-specific language and design blocks from files', () => {
    const ws = mkdtempSync(join(tmpdir(), 'autocode-compose-'))
    mkdirSync(join(ws, 'platform'), { recursive: true })
    writeFileSync(join(ws, 'platform', 'go.mod'), 'module x\n', 'utf8')
    mkdirSync(join(ws, 'web'), { recursive: true })
    writeFileSync(join(ws, 'web', 'package.json'), '{}', 'utf8')
    writeFileSync(join(ws, 'web', 'tsconfig.json'), '{}', 'utf8')
    writeFileSync(join(ws, 'tailwind.config.ts'), 'export default {}\n', 'utf8')

    const block = composeAgentGuidance({
      templatesRoot,
      workspaceFolder: ws,
      mode: 'implement_clean',
      designMd: 'Touch platform/internal and web/src/components',
    })

    expect(block).toContain('Language guidance')
    expect(block).toContain('Go — implement')
    expect(block).toContain('TypeScript — implement')
    expect(block).toContain('Design: React + Tailwind')

    rmSync(ws, { recursive: true, force: true })
  })
})

describe('buildWorkspaceStackProfile', () => {
  it('lists languages and applied prompt files for UI', () => {
    const ws = mkdtempSync(join(tmpdir(), 'autocode-profile-'))
    mkdirSync(join(ws, 'platform'), { recursive: true })
    writeFileSync(join(ws, 'platform', 'go.mod'), 'module x\n', 'utf8')

    const profile = buildWorkspaceStackProfile(templatesRoot, ws)
    expect(profile.stack_id).toBe('go')
    expect(profile.languages).toHaveLength(1)
    expect(profile.languages[0]!.prompts.some(p => p.mode === 'implement_clean' && p.exists)).toBe(
      true,
    )

    rmSync(ws, { recursive: true, force: true })
  })
})
