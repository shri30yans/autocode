import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export interface DaemonState {
  pid: number
  port: number
  api: string
  started_at: string
}

export function daemonStatePath(repoRoot: string): string {
  const dir = join(repoRoot, 'autocode')
  mkdirSync(dir, { recursive: true })
  return join(dir, 'daemon.json')
}

export function writeDaemonState(repoRoot: string, state: DaemonState): void {
  writeFileSync(daemonStatePath(repoRoot), `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

export function readDaemonState(repoRoot: string): DaemonState | null {
  const path = daemonStatePath(repoRoot)
  if (!existsSync(path)) return null
  return JSON.parse(readFileSync(path, 'utf8')) as DaemonState
}

export function clearDaemonState(repoRoot: string): void {
  const path = daemonStatePath(repoRoot)
  if (existsSync(path)) unlinkSync(path)
}
