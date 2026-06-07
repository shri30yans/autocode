import type { ResolvedSpawnCommand } from '../types.js'

export type PlatformCliId = 'windows' | 'posix'

export interface PlatformCli {
  readonly id: PlatformCliId
  commandOnPath(command: string): boolean
  resolveSpawnCommand(command: string): ResolvedSpawnCommand
  killProcessTree(pid: number): void
}
