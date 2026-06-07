import { spawnSync } from 'node:child_process'
import { unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildWindowsPickFolderScript } from './pickFolderWindowsScript.js'

/** Native OS folder picker. Returns null when the user cancels. */
export function pickFolder(initialPath?: string): string | null {
  if (process.platform === 'win32') return pickFolderWindows(initialPath ?? '')
  if (process.platform === 'darwin') return pickFolderMac(initialPath)
  return pickFolderLinux(initialPath)
}

function pickFolderWindows(initialPath: string): string | null {
  const scriptPath = join(tmpdir(), `autocode-pick-${process.pid}.ps1`)
  writeFileSync(scriptPath, buildWindowsPickFolderScript(initialPath), 'utf8')
  try {
    const result = spawnSync(
      'powershell.exe',
      ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { encoding: 'utf8',
        windowsHide: false,
        timeout: 120_000,
      },
    )
    if (result.error) throw result.error
    if (result.status !== 0) {
      throw new Error(result.stderr?.trim() || `folder picker exited with code ${result.status}`)
    }
    const out = result.stdout.trim()
    return out || null
  } finally {
    try {
      unlinkSync(scriptPath)
    } catch {
      // ignore temp cleanup
    }
  }
}

function pickFolderMac(initialPath?: string): string | null {
  const start = initialPath ? ` at folder (POSIX file ${JSON.stringify(initialPath)})` : ''
  const result = spawnSync(
    'osascript',
    ['-e', `POSIX path of (choose folder with prompt "Select project folder"${start})`],
    { encoding: 'utf8', timeout: 120_000 },
  )
  if (result.error) throw result.error
  if (result.status !== 0) return null
  const out = result.stdout.trim().replace(/\/$/, '')
  return out || null
}

function pickFolderLinux(initialPath?: string): string | null {
  const start = initialPath ?? '.'
  const result = spawnSync(
    'zenity',
    ['--file-selection', '--directory', '--title=Select project folder', `--filename=${start}/`],
    { encoding: 'utf8', timeout: 120_000 },
  )
  if (result.error) {
    throw new Error('zenity is required for folder pick on Linux')
  }
  if (result.status !== 0) return null
  const out = result.stdout.trim()
  return out || null
}
