import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { SessionStore } from '../server/sessions.js'
import { PlanStore } from '../server/store.js'
import type { AutocodeConfig } from '../server/types.js'
import { defaultExecutionYaml } from '../server/templates.js'
import yaml from 'js-yaml'

function testConfig(workspace: string): AutocodeConfig {
  return {
    port: 9480,
    repoRoot: workspace,
    agents: {
      codex: { command: 'codex', args: ['exec'], promptViaStdin: true, defaultModel: '', models: [] },
      claude: { command: 'claude', args: ['-p'], promptAsArg: true, defaultModel: '', models: [] },
      cursor: { command: 'cursor-agent', args: ['-p'], promptAsArg: true, defaultModel: '', models: [] },
      opencode: { command: 'opencode', args: ['run'], promptAsArg: true, defaultModel: '', models: [] },
    },
    concurrency: 1,
    maxRuntimeMinutes: 120,
  }
}

function seedPlan(store: PlanStore, planId: string): void {
  const dir = join(store.plansRoot(), planId)
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'meta.yaml'),
    yaml.dump({
      id: planId,
      title: 'Chat test',
      intent: 'test',
      status: 'ready',
      lead_agent: 'claude',
      current_phase: 'spec',
      workflow_id: 'ship-default',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
    'utf8',
  )
  writeFileSync(join(dir, 'requirements.md'), '# Chat test\n\n', 'utf8')
  writeFileSync(join(dir, 'design.md'), '# Design\n\n', 'utf8')
  writeFileSync(join(dir, 'tasks.md'), '# Tasks\n\n', 'utf8')
  writeFileSync(join(dir, 'execution.yaml'), yaml.dump(defaultExecutionYaml()), 'utf8')
}

describe('chat session continuity', () => {
  it('keeps the same session active across chat turns and preserves all messages', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'autocode-chat-'))
    const config = testConfig(workspace)
    const store = new PlanStore(config, () => workspace, join(workspace, 'skills'))
    const planId = 'chat-plan'
    seedPlan(store, planId)

    const session = store.sessions.createSession(planId, 'claude', 'chat test')
    store.appendMessage(planId, 'user', 'hi')
    store.appendMessage(planId, 'assistant', 'hello')

    store.sessions.finalizeSessionIfIdle(planId, session.id, { chat: true })

    const afterFirst = store.sessions.readSession(planId, session.id)
    expect(afterFirst?.status).toBe('running')
    expect(store.sessions.readIndex(planId).active_session_id).toBe(session.id)

    store.appendMessage(planId, 'user', 'second message')
    const reused = store.sessions.getOrCreateActiveSession(planId, 'claude', 'chat test')
    expect(reused.id).toBe(session.id)

    const prompt = store.buildChatPrompt(store.readMeta(planId), 'claude')
    expect(prompt).toContain('second message')
    expect(prompt).not.toContain('requirements.md')
    expect(prompt).not.toContain('**assistant**')

    store.sessions.updateCliSession(planId, session.id, {
      cli_session_id: '019ea2d4-63d3-74b2-b419-2e9b069973b2',
      cli_agent: 'codex',
    })
    store.appendMessage(planId, 'assistant', 'follow up ok')

    const detail = store.getPlanDetail(planId)
    expect(detail.messages).toHaveLength(4)
    expect(detail.messages.map(m => m.role)).toEqual(['user', 'assistant', 'user', 'assistant'])
    expect(detail.active_session_id).toBe(session.id)

    rmSync(workspace, { recursive: true, force: true })
  })

  it('closes workflow sessions but not chat sessions', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'autocode-chat-'))
    const config = testConfig(workspace)
    const sessions = new SessionStore(() => join(workspace, 'autocode', 'plans', 'p1'))
    const planId = 'p1'
    mkdirSync(join(workspace, 'autocode', 'plans', planId, 'sessions'), { recursive: true })

    const session = sessions.createSession(planId, 'claude', 'workflow')
    const sub = sessions.createSubsession({
      projectId: planId,
      sessionId: session.id,
      jobId: 'job-1',
      agent: 'claude',
      phaseId: 'spec',
      phaseTitle: 'Spec',
    })
    sessions.updateSubsessionStatus(planId, session.id, sub.id, 'completed')

    sessions.finalizeSessionIfIdle(planId, session.id)
    const closed = sessions.readSession(planId, session.id)
    expect(closed?.status).toBe('done')

    const chat = sessions.createSession(planId, 'claude', 'chat')
    const chatSub = sessions.createSubsession({
      projectId: planId,
      sessionId: chat.id,
      jobId: 'job-2',
      agent: 'claude',
      phaseId: 'chat',
      phaseTitle: 'Chat',
    })
    sessions.updateSubsessionStatus(planId, chat.id, chatSub.id, 'completed')
    sessions.finalizeSessionIfIdle(planId, chat.id, { chat: true })
    expect(sessions.readSession(planId, chat.id)?.status).toBe('running')

    rmSync(workspace, { recursive: true, force: true })
  })
})

describe('deletePlan', () => {
  it('removes the plan folder from disk', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'autocode-delete-'))
    const config = testConfig(workspace)
    const store = new PlanStore(config, () => workspace, join(workspace, 'skills'))
    seedPlan(store, 'gone')
    expect(store.listPlans()).toHaveLength(1)
    store.deletePlan('gone')
    expect(store.listPlans()).toHaveLength(0)
    expect(() => store.readMeta('gone')).toThrow(/not found/)
    rmSync(workspace, { recursive: true, force: true })
  })
})
