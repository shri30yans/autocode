import { describe, expect, it } from 'vitest'
import { JobQueue } from '../server/queue.js'
import type { AgentJob } from '../server/types.js'

function job(id: string, planId: string): AgentJob {
  return {
    id,
    planId,
    sessionId: 's1',
    subsessionId: 'sub1',
    phaseId: 'chat',
    agent: 'claude',
    status: 'queued',
    enqueuedAt: new Date().toISOString(),
  }
}

describe('JobQueue.findJob', () => {
  it('finds active and completed jobs', async () => {
    const queue = new JobQueue(1, async () => {
      await new Promise(r => setTimeout(r, 20))
    })

    const q = job('q1', 'p1')
    queue.enqueue(q)
    expect(queue.findJob('q1')?.status).toBe('running')

    await new Promise(r => setTimeout(r, 60))
    expect(queue.findJob('q1')?.status).toBe('completed')
  })

  it('kills queued jobs when kill switch is on', () => {
    const queue = new JobQueue(1, async () => {
      await new Promise(r => setTimeout(r, 500))
    })
    queue.setKillSwitch(true)
    const q = job('q2', 'p2')
    queue.enqueue(q)
    expect(queue.findJob('q2')?.status).toBe('killed')
  })

  it('returns null for unknown id', () => {
    const queue = new JobQueue(1, async () => {})
    expect(queue.findJob('missing')).toBeNull()
  })
})
