#!/usr/bin/env node
/**
 * Autocode CLI — daemon control, sessions, agent spawn, job wait, logs.
 */
import { parseArgs } from 'node:util'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AgentJob, PlanDetail } from '../server/types.js'
import { apiFetch, parseGlobalFlags, printJson } from './lib/api.js'
import { cmdDaemonStart, cmdDaemonStatus, cmdDaemonStop } from './lib/daemon.js'
import { followJobLogs, waitForJob } from './lib/wait.js'

import { parseHarnessRole } from '../lib/harness.js'

function usage(): string {
  return `autocode — universal agent orchestration CLI

Usage:
  autocode daemon start [--foreground] [--port N]
  autocode daemon stop
  autocode daemon status

  autocode workspace show
  autocode workspace use --folder DIR

  autocode session list
  autocode session show --id ID
  autocode session create [--title TEXT] [--workflow ID]
  autocode session delete --id ID

  autocode chat --plan-id ID --message TEXT [--role planner] [--new-session] [--wait]
  autocode execute --plan-id ID [--phase ID] [--role ROLE] [--new-session] [--wait]
  autocode spawn --role ROLE --message TEXT

  autocode harness show
  autocode memory show
  autocode memory append --text LINE

  autocode workflow list
  autocode workflow show --plan-id ID
  autocode logs --plan-id ID [--subsession ID] [--follow] [--job-id ID]

  autocode fleet status
  autocode fleet pause
  autocode fleet resume

  autocode probe
  autocode sync-skills --workspace DIR

Global: [--api URL]  (default http://127.0.0.1:9480)
`
}

function jobFromResponse(body: unknown): AgentJob | null {
  if (!body || typeof body !== 'object') return null
  const o = body as Record<string, unknown>
  if (o.job && typeof o.job === 'object') return o.job as AgentJob
  if (typeof o.id === 'string' && typeof o.status === 'string') return o as unknown as AgentJob
  return null
}

async function finishJob(base: string, body: unknown, wait: boolean): Promise<number> {
  const job = jobFromResponse(body)
  if (!wait || !job) {
    printJson(body)
    return 0
  }
  const final = await waitForJob(base, job.id)
  printJson({ job: final })
  return final.status === 'completed' ? 0 : 1
}

async function cmdChat(base: string, args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      'plan-id': { type: 'string' },
      role: { type: 'string', default: 'planner' },
      message: { type: 'string' },
      'new-session': { type: 'boolean', default: false },
      wait: { type: 'boolean', default: false },
    },
    allowPositionals: false,
  })
  if (!values['plan-id'] || !values.message) {
    throw new Error('chat requires --plan-id and --message')
  }
  const role = parseHarnessRole(values.role ?? 'planner')
  const result = await apiFetch(base, `/api/plans/${values['plan-id']}/chat`, {
    method: 'POST',
    body: JSON.stringify({
      prompt: values.message,
      role,
      new_session: values['new-session'] ?? false,
    }),
  })
  return finishJob(base, result, values.wait ?? false)
}

async function cmdExecute(base: string, args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      'plan-id': { type: 'string' },
      phase: { type: 'string' },
      role: { type: 'string' },
      'new-session': { type: 'boolean', default: false },
      wait: { type: 'boolean', default: false },
    },
    allowPositionals: false,
  })
  if (!values['plan-id']) throw new Error('execute requires --plan-id')
  const body: Record<string, unknown> = { new_session: values['new-session'] ?? false }
  if (values.phase) body.phase = values.phase
  if (values.role) body.role = parseHarnessRole(values.role)
  const result = await apiFetch(base, `/api/plans/${values['plan-id']}/execute`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  return finishJob(base, result, values.wait ?? false)
}

async function cmdSpawn(base: string, args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { role: { type: 'string' }, message: { type: 'string' } },
    allowPositionals: false,
  })
  if (!values.role || !values.message) throw new Error('spawn requires --role and --message')
  const result = await apiFetch(base, '/api/spawn', {
    method: 'POST',
    body: JSON.stringify({
      role: parseHarnessRole(values.role),
      prompt: values.message,
    }),
  })
  printJson(result)
  return 0
}

async function cmdProbe(base: string): Promise<number> {
  printJson(await apiFetch(base, '/api/agents/probe'))
  return 0
}

async function cmdSyncSkills(args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { workspace: { type: 'string' } },
    allowPositionals: false,
  })
  if (!values.workspace) throw new Error('sync-skills requires --workspace DIR')
  const { syncBundledSkillsToWorkspace } = await import('../server/syncSkills.js')
  const { resolveUiRoot } = await import('../server/paths.js')
  const uiRoot = resolveUiRoot(dirname(fileURLToPath(import.meta.url)))
  const synced = syncBundledSkillsToWorkspace(values.workspace, join(uiRoot, 'skills'))
  printJson({ synced: synced.length, paths: synced })
  return 0
}

async function cmdWorkspaceShow(base: string): Promise<number> {
  printJson(await apiFetch(base, '/api/workspace'))
  return 0
}

async function cmdWorkspaceUse(base: string, args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { folder: { type: 'string' } },
    allowPositionals: false,
  })
  if (!values.folder) throw new Error('workspace use requires --folder DIR')
  printJson(
    await apiFetch(base, '/api/workspace', {
      method: 'POST',
      body: JSON.stringify({ folder: values.folder }),
    }),
  )
  return 0
}

async function cmdSessionList(base: string): Promise<number> {
  printJson(await apiFetch(base, '/api/plans'))
  return 0
}

async function cmdSessionShow(base: string, args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { id: { type: 'string' } },
    allowPositionals: false,
  })
  if (!values.id) throw new Error('session show requires --id ID')
  printJson(await apiFetch(base, `/api/plans/${values.id}`))
  return 0
}

async function cmdSessionCreate(base: string, args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      title: { type: 'string' },
      workflow: { type: 'string' },
    },
    allowPositionals: false,
  })
  printJson(
    await apiFetch(base, '/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ title: values.title, workflow: values.workflow }),
    }),
  )
  return 0
}

async function cmdSessionDelete(base: string, args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { id: { type: 'string' } },
    allowPositionals: false,
  })
  if (!values.id) throw new Error('session delete requires --id ID')
  printJson(await apiFetch(base, `/api/plans/${values.id}`, { method: 'DELETE' }))
  return 0
}

async function cmdWorkflowList(base: string): Promise<number> {
  printJson(await apiFetch(base, '/api/workflows'))
  return 0
}

async function cmdWorkflowShow(base: string, args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { 'plan-id': { type: 'string' } },
    allowPositionals: false,
  })
  if (!values['plan-id']) throw new Error('workflow show requires --plan-id ID')
  printJson(await apiFetch(base, `/api/plans/${values['plan-id']}/execution/yaml`))
  return 0
}

function latestSubsession(plan: PlanDetail): { sessionId: string; subId: string } | null {
  for (const session of [...plan.sessions].reverse()) {
    for (const sub of [...session.subsessions].reverse()) {
      if (sub.log_line_count > 0 || sub.status === 'running') {
        return { sessionId: session.id, subId: sub.id }
      }
    }
  }
  const active = plan.active_session_id
  if (active) {
    const session = plan.sessions.find(s => s.id === active)
    const sub = session?.subsessions.at(-1)
    if (session && sub) return { sessionId: session.id, subId: sub.id }
  }
  return null
}

async function cmdLogs(base: string, args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      'plan-id': { type: 'string' },
      subsession: { type: 'string' },
      follow: { type: 'boolean', default: false },
      'job-id': { type: 'string' },
    },
    allowPositionals: false,
  })
  if (!values['plan-id']) throw new Error('logs requires --plan-id ID')

  if (values.follow) {
    await followJobLogs(base, {
      jobId: values['job-id'],
      planId: values['plan-id'],
      subsessionId: values.subsession,
    })
    return 0
  }

  const plan = (await apiFetch(base, `/api/plans/${values['plan-id']}`)) as PlanDetail
  let sessionId: string | undefined
  let subId = values.subsession
  if (!subId) {
    const latest = latestSubsession(plan)
    if (!latest) {
      printJson({ lines: [] })
      return 0
    }
    sessionId = latest.sessionId
    subId = latest.subId
  } else {
    for (const session of plan.sessions) {
      if (session.subsessions.some(s => s.id === subId)) {
        sessionId = session.id
        break
      }
    }
    if (!sessionId) throw new Error(`Subsession not found: ${subId}`)
  }

  printJson(
    await apiFetch(
      base,
      `/api/plans/${values['plan-id']}/sessions/${sessionId}/subsessions/${subId}/logs`,
    ),
  )
  return 0
}

async function cmdFleet(base: string, sub: string): Promise<number> {
  switch (sub) {
    case 'status':
      printJson(await apiFetch(base, '/api/agent-view'))
      return 0
    case 'pause':
      printJson(await apiFetch(base, '/api/kill', { method: 'POST', body: '{"active":true}' }))
      return 0
    case 'resume':
      printJson(await apiFetch(base, '/api/kill/reset', { method: 'POST', body: '{}' }))
      return 0
    default:
      throw new Error(`Unknown fleet command: ${sub} (status | pause | resume)`)
  }
}

async function cmdHarnessShow(base: string): Promise<number> {
  printJson(await apiFetch(base, '/api/workspace/harness'))
  return 0
}

async function cmdMemoryShow(base: string): Promise<number> {
  printJson(await apiFetch(base, '/api/workspace/memory'))
  return 0
}

async function cmdMemoryAppend(base: string, args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { text: { type: 'string' } },
    allowPositionals: false,
  })
  if (!values.text) throw new Error('memory append requires --text')
  printJson(
    await apiFetch(base, '/api/workspace/memory/append', {
      method: 'POST',
      body: JSON.stringify({ text: values.text }),
    }),
  )
  return 0
}

async function main(): Promise<number> {
  const { api, rest } = parseGlobalFlags(process.argv.slice(2))
  const command = rest.shift()
  if (!command || command === '--help' || command === '-h') {
    console.log(usage())
    return command ? 0 : 1
  }

  if (command === 'daemon') {
    const sub = rest.shift()
    switch (sub) {
      case 'start':
        return cmdDaemonStart(rest)
      case 'stop':
        return cmdDaemonStop(rest)
      case 'status':
        return cmdDaemonStatus(rest)
      default:
        throw new Error(`Unknown daemon command: ${sub ?? '(none)'}\n${usage()}`)
    }
  }

  if (command === 'sync-skills') return cmdSyncSkills(rest)

  if (command === 'workspace') {
    const sub = rest.shift()
    switch (sub) {
      case 'show':
        return cmdWorkspaceShow(api)
      case 'use':
        return cmdWorkspaceUse(api, rest)
      default:
        throw new Error(`Unknown workspace command: ${sub ?? '(none)'}`)
    }
  }

  if (command === 'session') {
    const sub = rest.shift()
    switch (sub) {
      case 'list':
        return cmdSessionList(api)
      case 'show':
        return cmdSessionShow(api, rest)
      case 'create':
        return cmdSessionCreate(api, rest)
      case 'delete':
        return cmdSessionDelete(api, rest)
      default:
        throw new Error(`Unknown session command: ${sub ?? '(none)'}`)
    }
  }

  if (command === 'fleet') {
    const sub = rest.shift()
    if (!sub) throw new Error('fleet requires status | pause | resume')
    return cmdFleet(api, sub)
  }

  switch (command) {
    case 'chat':
      return cmdChat(api, rest)
    case 'execute':
      return cmdExecute(api, rest)
    case 'spawn':
      return cmdSpawn(api, rest)
    case 'probe':
      return cmdProbe(api)
    case 'workflow': {
      const sub = rest.shift()
      if (sub === 'list') return cmdWorkflowList(api)
      if (sub === 'show') return cmdWorkflowShow(api, rest)
      throw new Error('workflow requires list | show')
    }
    case 'logs':
      return cmdLogs(api, rest)
    case 'harness':
      if (rest.shift() !== 'show') throw new Error('harness only supports show')
      return cmdHarnessShow(api)
    case 'memory': {
      const sub = rest.shift()
      if (sub === 'show') return cmdMemoryShow(api)
      if (sub === 'append') return cmdMemoryAppend(api, rest)
      throw new Error('memory requires show | append')
    }
    default:
      throw new Error(`Unknown command: ${command}\n${usage()}`)
  }
}

main()
  .then(code => process.exit(code))
  .catch(err => {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  })
