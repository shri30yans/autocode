import { spawn } from 'node:child_process'
import { commandOnPath } from './cli/index.js'
import type { EditorKind } from './types.js'

const EDITOR_COMMANDS: Record<EditorKind, { command: string; args: (folder: string) => string[] }> =
  {
    vscode: {
      command: 'code',
      args: folder => [folder],
    },
    cursor: {
      command: 'cursor',
      args: folder => [folder],
    },
    intellij: {
      command: process.platform === 'win32' ? 'idea64' : 'idea',
      args: folder => [folder],
    },
    opencode: {
      command: 'opencode',
      args: () => [],
    },
  }

export function openEditor(kind: EditorKind, folder: string): { command: string; args: string[] } {
  const spec = EDITOR_COMMANDS[kind]
  const args = spec.args(folder)
  spawnDetached(spec.command, args, folder)
  return { command: spec.command, args }
}

const FILE_OPEN_COMMANDS = ['cursor', 'code'] as const

export function openWorkspaceFile(absolutePath: string): { command: string; args: string[] } {
  for (const command of FILE_OPEN_COMMANDS) {
    if (!commandOnPath(command)) continue
    spawnDetached(command, [absolutePath], absolutePath)
    return { command, args: [absolutePath] }
  }
  throw new Error('Neither cursor nor code found on PATH — install one to open files')
}

function spawnDetached(command: string, args: string[], cwd: string): void {
  const child = spawn(command, args, {
    cwd,
    detached: true,
    stdio: 'ignore',
    shell: process.platform === 'win32',
  })
  child.unref()
}
