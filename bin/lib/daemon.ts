import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { readDaemonState } from '../../server/daemonState.js'
import { loadConfig } from '../../server/store.js'
import { resolveUiRoot } from '../../server/paths.js'
import { apiFetch, DEFAULT_API, printJson, probeHealth } from './api.js'

function uiRoot(): string {
  return resolveUiRoot(dirname(fileURLToPath(import.meta.url)))
}

function serverEntry(root: string): { command: string; args: string[] } {
  const built = join(root, 'dist/server/index.js')
  if (existsSync(built)) {
    return { command: process.execPath, args: [built] }
  }
  const tsxBin = join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs')
  if (existsSync(tsxBin)) {
    return { command: process.execPath, args: [tsxBin, join(root, 'server/index.ts')] }
  }
  throw new Error('Build the server (npm run build) or install dependencies (npm install)')
}

async function waitForHealth(api: string, attempts = 40): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    if (await probeHealth(api)) return
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error(`Daemon did not become healthy at ${api}`)
}

export async function cmdDaemonStart(args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      foreground: { type: 'boolean', default: false, short: 'f' },
      port: { type: 'string' },
    },
    allowPositionals: false,
  })
  const root = uiRoot()
  const config = loadConfig(root)
  const port = values.port ? Number(values.port) : config.port
  if (!Number.isFinite(port) || port <= 0) throw new Error('Invalid --port')
  const api = `http://127.0.0.1:${port}`

  if (await probeHealth(api)) {
    printJson({ ok: true, already_running: true, api })
    return 0
  }

  const { command, args: serverArgs } = serverEntry(root)
  const env = { ...process.env, AUTOCODE_PORT: String(port) }
  const child = spawn(command, serverArgs, {
    cwd: root,
    env,
    detached: !values.foreground,
    stdio: values.foreground ? 'inherit' : 'ignore',
    windowsHide: true,
  })

  if (!values.foreground) {
    child.unref()
    await waitForHealth(api)
    const state = readDaemonState(config.repoRoot)
    printJson({ ok: true, api, pid: state?.pid ?? child.pid, daemon: state })
    return 0
  }

  return new Promise(resolve => {
    child.on('exit', code => resolve(code ?? 0))
  })
}

export async function cmdDaemonStop(args: string[]): Promise<number> {
  parseArgs({ args, allowPositionals: false })
  const root = uiRoot()
  const config = loadConfig(root)
  const api = DEFAULT_API
  const state = readDaemonState(config.repoRoot)

  if (await probeHealth(api)) {
    try {
      await apiFetch(api, '/api/daemon/shutdown', { method: 'POST', body: '{}' })
    } catch {
      // fall through to pid kill
    }
    for (let i = 0; i < 20; i++) {
      if (!(await probeHealth(api))) break
      await new Promise(r => setTimeout(r, 200))
    }
  }

  if (state?.pid && (await probeHealth(api))) {
    try {
      process.kill(state.pid)
    } catch (err) {
      throw new Error(
        `Daemon still running; could not kill pid ${state.pid}: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
    await new Promise(r => setTimeout(r, 500))
  }

  if (await probeHealth(api)) {
    throw new Error('Daemon still running after shutdown request')
  }

  printJson({ ok: true, stopped: true })
  return 0
}

export async function cmdDaemonStatus(args: string[]): Promise<number> {
  parseArgs({ args, allowPositionals: false })
  const root = uiRoot()
  const config = loadConfig(root)
  const api = DEFAULT_API
  const onDisk = readDaemonState(config.repoRoot)
  const healthy = await probeHealth(api)
  if (!healthy) {
    printJson({ ok: false, running: false, on_disk: onDisk, api })
    return 1
  }
  const status = (await apiFetch(api, '/api/daemon/status')) as Record<string, unknown>
  printJson({ ok: true, running: true, ...status, on_disk: onDisk })
  return 0
}
