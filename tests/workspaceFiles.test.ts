import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
import {
  clearWorkspaceFileIndex,
  searchWorkspaceFiles,
} from '../server/workspaceFiles.js'

describe('searchWorkspaceFiles', () => {
  afterEach(() => {
    clearWorkspaceFileIndex()
  })

  it('ranks exact basename matches above deep paths', () => {
    const root = mkdtempSync(join(tmpdir(), 'autocode-files-'))
    writeFileSync(join(root, 'plan.md'), '# plan')
    mkdirSync(join(root, 'docs', 'nested'), { recursive: true })
    writeFileSync(join(root, 'docs', 'nested', 'plan.md'), '# other')

    const hits = searchWorkspaceFiles(root, 'plan.md', 10)

    expect(hits[0]).toBe('plan.md')
    expect(hits).toContain('docs/nested/plan.md')
  })

  it('returns shallow files first for an empty query', () => {
    const root = mkdtempSync(join(tmpdir(), 'autocode-files-'))
    writeFileSync(join(root, 'plan.md'), '# plan')
    mkdirSync(join(root, 'docs'), { recursive: true })
    writeFileSync(join(root, 'docs', 'guide.md'), '# guide')
    mkdirSync(join(root, 'docs', 'deep'), { recursive: true })
    writeFileSync(join(root, 'docs', 'deep', 'note.md'), '# note')

    const hits = searchWorkspaceFiles(root, '', 3)

    expect(hits).toContain('plan.md')
    expect(hits.indexOf('plan.md')).toBeLessThan(hits.indexOf('docs/deep/note.md'))
  })
})
