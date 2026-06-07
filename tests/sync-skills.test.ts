import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { projectSkillRoots, syncBundledSkillsToWorkspace } from '../server/syncSkills.js'

describe('syncBundledSkillsToWorkspace', () => {
  it('copies bundled skills into every agent project skill directory', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'autocode-sync-'))
    const bundled = join(workspace, 'bundled')
    mkdirSync(join(bundled, 'autocode-planner'), { recursive: true })
    const body = '---\nname: autocode-planner\ndescription: test\n---\n\n# Planner\n'
    writeFileSync(join(bundled, 'autocode-planner', 'SKILL.md'), body, 'utf8')

    syncBundledSkillsToWorkspace(workspace, bundled)

    for (const root of projectSkillRoots(workspace)) {
      const dest = join(root, 'autocode-planner', 'SKILL.md')
      expect(readFileSync(dest, 'utf8')).toBe(body)
    }

    rmSync(workspace, { recursive: true, force: true })
  })
})
