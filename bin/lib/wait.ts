import WebSocket from 'ws'
import type { AgentJob, JobStatus } from '../../server/types.js'
import { apiFetch } from './api.js'

const TERMINAL: Set<JobStatus> = new Set(['completed', 'failed', 'killed', 'timeout'])

function wsUrl(apiBase: string): string {
  const u = new URL(apiBase)
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
  u.pathname = '/ws'
  u.search = ''
  return u.toString()
}

export async function waitForJob(base: string, jobId: string, timeoutMs = 0): Promise<AgentJob> {
  const started = Date.now()
  for (;;) {
    const job = (await apiFetch(base, `/api/jobs/${jobId}`)) as AgentJob
    if (TERMINAL.has(job.status)) return job
    if (timeoutMs > 0 && Date.now() - started >= timeoutMs) {
      throw new Error(`Timed out waiting for job ${jobId}`)
    }
    await new Promise(r => setTimeout(r, 750))
  }
}

export function followJobLogs(
  apiBase: string,
  opts: { jobId?: string; planId?: string; subsessionId?: string },
): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl(apiBase))
    ws.on('error', reject)
    ws.on('open', () => {})
    ws.on('message', raw => {
      try {
        const event = JSON.parse(String(raw)) as {
          type: string
          jobId?: string
          subsessionId?: string
          stream?: string
          line?: string
          job?: AgentJob
        }
        if (event.type === 'job_log') {
          if (opts.jobId && event.jobId !== opts.jobId) return
          if (opts.subsessionId && event.subsessionId !== opts.subsessionId) return
          if (opts.planId && event.jobId) {
            // plan filter applied after job_status when we know mapping — accept all logs for jobId match only
          }
          if (event.line != null) {
            process.stdout.write(`${event.line}\n`)
          }
        }
        if (event.type === 'job_status' && event.job) {
          if (opts.jobId && event.job.id !== opts.jobId) return
          if (opts.planId && event.job.planId !== opts.planId) return
          if (TERMINAL.has(event.job.status)) {
            ws.close()
            resolve()
          }
        }
      } catch {
        // ignore malformed frames
      }
    })
    ws.on('close', () => resolve())
  })
}
