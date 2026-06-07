import type { AgentJob, JobStatus } from './types.js'

export type JobRunner = (job: AgentJob) => Promise<void>

export class JobQueue {
  private readonly concurrency: number
  private readonly runJob: JobRunner
  private queue: AgentJob[] = []
  private active = new Map<string, AgentJob>()
  private history: AgentJob[] = []
  private killed = false
  private abortControllers = new Map<string, AbortController>()

  constructor(concurrency: number, runJob: JobRunner) {
    this.concurrency = Math.max(1, concurrency)
    this.runJob = runJob
  }

  enqueue(job: AgentJob): void {
    if (this.killed) {
      job.status = 'killed'
      job.error = 'Kill switch active'
      this.history.unshift(job)
      return
    }
    this.queue.push(job)
    void this.pump()
  }

  setKillSwitch(active: boolean): void {
    this.killed = active
    if (active) {
      for (const [id, controller] of this.abortControllers) {
        controller.abort()
        const job = this.active.get(id)
        if (job) {
          job.status = 'killed'
          job.finishedAt = new Date().toISOString()
          job.error = 'Killed by operator'
          this.finish(job)
        }
      }
      for (const job of this.queue) {
        job.status = 'killed'
        job.error = 'Killed by operator'
        job.finishedAt = new Date().toISOString()
        this.history.unshift(job)
      }
      this.queue = []
    }
  }

  isKillSwitchActive(): boolean {
    return this.killed
  }

  registerAbort(jobId: string, controller: AbortController): void {
    this.abortControllers.set(jobId, controller)
  }

  clearAbort(jobId: string): void {
    this.abortControllers.delete(jobId)
  }

  getSnapshot(): { active: AgentJob[]; queued: AgentJob[]; recent: AgentJob[] } {
    return {
      active: [...this.active.values()],
      queued: [...this.queue],
      recent: this.history.slice(0, 50),
    }
  }

  hasActiveForPlan(planId: string): boolean {
    return this.hasRunningForPlan(planId) || this.hasQueuedForPlan(planId)
  }

  hasRunningForPlan(planId: string): boolean {
    for (const job of this.active.values()) {
      if (job.planId === planId) return true
    }
    return false
  }

  hasQueuedForPlan(planId: string): boolean {
    return this.queue.some(job => job.planId === planId)
  }

  removeQueuedForPlan(planId: string): number {
    const before = this.queue.length
    this.queue = this.queue.filter(job => job.planId !== planId)
    return before - this.queue.length
  }

  private finish(job: AgentJob): void {
    this.active.delete(job.id)
    this.history.unshift(job)
    if (this.history.length > 200) this.history.length = 200
    void this.pump()
  }

  private async pump(): Promise<void> {
    while (!this.killed && this.active.size < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift()
      if (!job) break
      job.status = 'running'
      job.startedAt = new Date().toISOString()
      this.active.set(job.id, job)

      void this.runJob(job)
        .then(() => {
          if (job.status === 'running') job.status = 'completed'
        })
        .catch(err => {
          job.status = 'failed'
          job.error = err instanceof Error ? err.message : String(err)
        })
        .finally(() => {
          job.finishedAt = new Date().toISOString()
          this.finish(job)
        })
    }
  }

  updateJobStatus(jobId: string, status: JobStatus, patch: Partial<AgentJob> = {}): AgentJob | null {
    const job = this.findJob(jobId)
    if (!job) return null
    job.status = status
    Object.assign(job, patch)
    return job
  }

  findJob(jobId: string): AgentJob | null {
    return (
      this.active.get(jobId) ??
      this.queue.find(j => j.id === jobId) ??
      this.history.find(j => j.id === jobId) ??
      null
    )
  }
}
