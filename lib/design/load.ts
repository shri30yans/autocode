import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DesignId } from './types.js'

export function loadDesignPrompt(
  templatesRoot: string,
  workspaceFolder: string,
  designId: DesignId,
  filename = 'ui.md',
): string | null {
  const workspacePath = join(workspaceFolder, 'autocode', 'design', designId, filename)
  if (existsSync(workspacePath)) {
    return readFileSync(workspacePath, 'utf8').trim()
  }
  const bundledPath = join(templatesRoot, 'design', designId, filename)
  if (!existsSync(bundledPath)) return null
  return readFileSync(bundledPath, 'utf8').trim()
}
