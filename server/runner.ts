import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { dirname } from 'node:path'
import { buildAgentSpawnPlan } from './cli/session.js'
import {
  commandOnPath,
  deliverStdin,
  killProcessTree,
  resolveSpawnCommand,
} from './cli/index.js'
import type { AgentConfig, AgentKind, AgentProbeResult, AutocodeConfig, AgentJob } from './types.js'

export type LogHandler = (jobId: string, stream: 'stdout' | 'stderr', line: string) => void

export { buildSpawnArgs, resolveSpawnCommand } from './cli/index.js'
export {
  buildAgentSpawnPlan,
  parseCliSessionId,
  resolveStoredCliSession,
} from './cli/session.js'

export async function probeAgent(kind: AgentKind, cfg: AgentConfig): Promise<AgentProbeResult> {
  const base: AgentProbeResult = { kind, installed: false, command: cfg.command }
  if (!commandOnPath(cfg.command)) {
    return { ...base, error: `${cfg.command} not found on PATH` }
  }
  const args = cfg.probeArgs ?? ['--version']
  const { command, prefixArgs } = resolveSpawnCommand(cfg.command)
  return new Promise(resolve => {
    const child = spawn(command, [...prefixArgs, ...args], {
      cwd: dirname(''),
      shell: false,
      env: process.env,
    })
    let out = ''
    child.stdout.on('data', (buf: Buffer) => {
      out += buf.toString()
    })
    child.stderr.on('data', (buf: Buffer) => {
      out += buf.toString()
    })
    child.on('error', err => resolve({ ...base, error: err.message }))
    child.on('close', code => {
      if (code === 0 || out.trim()) {
        resolve({ ...base, installed: true, version: out.trim().split('\n')[0]?.slice(0, 120) })
      } else {
        resolve({ ...base, installed: true, version: 'probe exit ' + String(code) })
      }
    })
  })
}

export class AgentRunner {
  private readonly config: AutocodeConfig
  private readonly onLog: LogHandler
  private readonly getCwd: () => string
  private readonly processes = new Map<string, ChildProcessWithoutNullStreams>()

  constructor(config: AutocodeConfig, onLog: LogHandler, getCwd: () => string) {
    this.config = config
    this.onLog = onLog
    this.getCwd = getCwd
  }

  killJob(jobId: string): void {
    const proc = this.processes.get(jobId)
    if (proc && !proc.killed) {
      proc.kill('SIGTERM')
      if (proc.pid != null) {
        killProcessTree(proc.pid)
      }
    }
  }

  killAll(): void {
    for (const id of this.processes.keys()) this.killJob(id)
  }

  async runJob(
    job: AgentJob,
    prompt: string,
    signal: AbortSignal,
    maxRuntimeMs: number,
    cliSessionId: string | null = null,
    model: string | null = null,
  ): Promise<number | null> {
    const agentCfg = this.config.agents[job.agent]
    if (!agentCfg) throw new Error(`Unknown agent ${job.agent}`)
    if (!commandOnPath(agentCfg.command)) {
      throw new Error(`${agentCfg.command} CLI not installed — add to PATH`)
    }

    const { command, args, stdinPrompt } = buildAgentSpawnPlan(
      job.agent,
      agentCfg,
      prompt,
      cliSessionId,
      model,
    )
    const resolved = resolveSpawnCommand(command)
    const spawnArgs = [...resolved.prefixArgs, ...args]
    const env = { ...process.env, ...agentCfg.extraEnv }

    return new Promise((resolve, reject) => {
      const child = spawn(resolved.command, spawnArgs, {
        cwd: this.getCwd(),
        env,
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
      }) as ChildProcessWithoutNullStreams

      this.processes.set(job.id, child)
      job.pid = child.pid

      let settled = false
      const finish = (code: number | null, err?: Error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        this.processes.delete(job.id)
        signal.removeEventListener('abort', onAbort)
        if (err) reject(err)
        else resolve(code)
      }

      const onAbort = () => {
        this.killJob(job.id)
        finish(null, new Error('Aborted'))
      }
      signal.addEventListener('abort', onAbort)

      const timer = setTimeout(() => {
        this.killJob(job.id)
        job.status = 'timeout'
        job.error = `Exceeded max runtime (${maxRuntimeMs / 60000} min)`
        finish(null, new Error(job.error))
      }, maxRuntimeMs)

      child.stdout.on('data', (buf: Buffer) => {
        for (const line of buf.toString().split(/\r?\n/)) {
          if (line) this.onLog(job.id, 'stdout', line)
        }
      })
      child.stderr.on('data', (buf: Buffer) => {
        for (const line of buf.toString().split(/\r?\n/)) {
          if (line) this.onLog(job.id, 'stderr', line)
        }
      })
      child.on('error', err => finish(null, err))
      child.on('close', code => finish(code))

      if (stdinPrompt !== null) {
        deliverStdin(child, stdinPrompt, err => finish(null, err))
      } else {
        child.stdin.end()
      }
    })
  }
}
