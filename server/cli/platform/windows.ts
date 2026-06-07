import { spawn, execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { ResolvedSpawnCommand } from '../types.js'
import type { PlatformCli } from './types.js'

/** Parse npm global `.cmd` shim into `node <script.js>`. */
export function parseNpmCmdShim(cmdPath: string): ResolvedSpawnCommand | null {
  const content = readFileSync(cmdPath, 'utf8')
  const match = content.match(/%dp0%\\([^"%\r\n]+\.js)/i)
  if (!match) return null
  const script = join(dirname(cmdPath), match[1]!)
  return { command: process.execPath, prefixArgs: [script] }
}

function whereCandidates(command: string): string[] {
  try {
    return execSync(`where.exe ${command}`, { encoding: 'utf8' })
      .trim()
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

export const windowsCli: PlatformCli = {
  id: 'windows',

  commandOnPath(command: string): boolean {
    return whereCandidates(command).length > 0
  },

  resolveSpawnCommand(command: string): ResolvedSpawnCommand {
    const candidates = whereCandidates(command)
    const cmdPath =
      candidates.find(p => /\.(cmd|bat)$/i.test(p)) ??
      candidates.find(p => /\.exe$/i.test(p)) ??
      candidates[0]
    if (!cmdPath) {
      return { command, prefixArgs: [] }
    }
    if (/\.exe$/i.test(cmdPath)) {
      return { command: cmdPath, prefixArgs: [] }
    }
    if (/\.(cmd|bat)$/i.test(cmdPath)) {
      const shim = parseNpmCmdShim(cmdPath)
      if (shim) return shim
    }
    return { command: cmdPath, prefixArgs: [] }
  },

  killProcessTree(pid: number): void {
    spawn('taskkill', ['/pid', String(pid), '/f', '/t'], { shell: true })
  },
}
