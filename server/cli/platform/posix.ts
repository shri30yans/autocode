import { accessSync, constants } from 'node:fs'
import { join } from 'node:path'
import type { ResolvedSpawnCommand } from '../types.js'
import type { PlatformCli } from './types.js'

function pathEntries(): string[] {
  return process.env.PATH?.split(':').filter(Boolean) ?? []
}

export const posixCli: PlatformCli = {
  id: 'posix',

  commandOnPath(command: string): boolean {
    for (const dir of pathEntries()) {
      try {
        accessSync(join(dir, command), constants.X_OK)
        return true
      } catch {
        // continue
      }
    }
    return false
  },

  resolveSpawnCommand(command: string): ResolvedSpawnCommand {
    return { command, prefixArgs: [] }
  },

  killProcessTree(pid: number): void {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      // process already exited
    }
  },
}
