import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { v4 as uuid } from 'uuid'
import type {
  AgentKind,
  JobStatus,
  RunStatus,
  SessionDoc,
  SessionSummary,
  SubsessionDoc,
} from './types.js'

const LOG_TAIL_MAX = 80

export class SessionStore {
  constructor(private readonly planDirFn: (projectId: string) => string) {}

  private sessionsRoot(projectId: string): string {
    return join(this.planDirFn(projectId), 'sessions')
  }

  private sessionDir(projectId: string, sessionId: string): string {
    return join(this.sessionsRoot(projectId), sessionId)
  }

  private indexPath(projectId: string): string {
    return join(this.sessionsRoot(projectId), 'index.json')
  }

  readIndex(projectId: string): { active_session_id: string | null; session_ids: string[] } {
    const path = this.indexPath(projectId)
    if (!existsSync(path)) {
      return { active_session_id: null, session_ids: [] }
    }
    return JSON.parse(readFileSync(path, 'utf8')) as {
      active_session_id: string | null
      session_ids: string[]
    }
  }

  writeIndex(projectId: string, index: { active_session_id: string | null; session_ids: string[] }): void {
    mkdirSync(this.sessionsRoot(projectId), { recursive: true })
    writeFileSync(this.indexPath(projectId), `${JSON.stringify(index, null, 2)}\n`, 'utf8')
  }

  createSession(projectId: string, leadAgent: AgentKind, intent: string): SessionDoc {
    const session: SessionDoc = {
      id: uuid(),
      project_id: projectId,
      status: 'running',
      lead_agent: leadAgent,
      intent,
      started_at: new Date().toISOString(),
      current_work: 'Starting orchestrator…',
      active_subsession_id: null,
    }
    mkdirSync(this.sessionDir(projectId, session.id), { recursive: true })
    mkdirSync(join(this.sessionDir(projectId, session.id), 'subsessions'), { recursive: true })
    writeFileSync(
      join(this.sessionDir(projectId, session.id), 'session.json'),
      `${JSON.stringify(session, null, 2)}\n`,
      'utf8',
    )
    const index = this.readIndex(projectId)
    index.session_ids.unshift(session.id)
    index.active_session_id = session.id
    this.writeIndex(projectId, index)
    return session
  }

  getOrCreateActiveSession(
    projectId: string,
    leadAgent: AgentKind,
    intent: string,
  ): SessionDoc {
    const index = this.readIndex(projectId)
    if (index.active_session_id) {
      const existing = this.readSession(projectId, index.active_session_id)
      if (existing && existing.status === 'running') return existing
    }
    return this.createSession(projectId, leadAgent, intent)
  }

  readSession(projectId: string, sessionId: string): SessionDoc | null {
    const path = join(this.sessionDir(projectId, sessionId), 'session.json')
    if (!existsSync(path)) return null
    return JSON.parse(readFileSync(path, 'utf8')) as SessionDoc
  }

  writeSession(session: SessionDoc): void {
    writeFileSync(
      join(this.sessionDir(session.project_id, session.id), 'session.json'),
      `${JSON.stringify(session, null, 2)}\n`,
      'utf8',
    )
  }

  createSubsession(input: {
    projectId: string
    sessionId: string
    jobId: string
    agent: AgentKind
    phaseId: string
    phaseTitle: string
    kind?: 'orchestrator' | 'subagent'
  }): SubsessionDoc {
    const sub: SubsessionDoc = {
      id: uuid(),
      session_id: input.sessionId,
      project_id: input.projectId,
      job_id: input.jobId,
      agent: input.agent,
      kind: input.kind ?? 'subagent',
      phase_id: input.phaseId,
      phase_title: input.phaseTitle,
      status: 'queued',
      work: `Queued: ${input.phaseTitle}`,
      started_at: new Date().toISOString(),
      log_line_count: 0,
    }
    const path = join(
      this.sessionDir(input.projectId, input.sessionId),
      'subsessions',
      `${sub.id}.json`,
    )
    writeFileSync(path, `${JSON.stringify(sub, null, 2)}\n`, 'utf8')
    const session = this.readSession(input.projectId, input.sessionId)
    if (session) {
      session.active_subsession_id = sub.id
      session.current_work = sub.work
      this.writeSession(session)
    }
    return sub
  }

  readSubsession(projectId: string, sessionId: string, subsessionId: string): SubsessionDoc | null {
    const path = join(
      this.sessionDir(projectId, sessionId),
      'subsessions',
      `${subsessionId}.json`,
    )
    if (!existsSync(path)) return null
    return JSON.parse(readFileSync(path, 'utf8')) as SubsessionDoc
  }

  findSubsessionByJobId(projectId: string, jobId: string): SubsessionDoc | null {
    for (const summary of this.listSessions(projectId)) {
      for (const sub of summary.subsessions) {
        if (sub.job_id === jobId) return sub
      }
    }
    return null
  }

  writeSubsession(sub: SubsessionDoc): void {
    const path = join(
      this.sessionDir(sub.project_id, sub.session_id),
      'subsessions',
      `${sub.id}.json`,
    )
    writeFileSync(path, `${JSON.stringify(sub, null, 2)}\n`, 'utf8')
  }

  appendSubsessionLog(
    projectId: string,
    sessionId: string,
    subsessionId: string,
    stream: 'stdout' | 'stderr',
    line: string,
  ): void {
    const logPath = join(
      this.sessionDir(projectId, sessionId),
      'subsessions',
      `${subsessionId}.log.jsonl`,
    )
    appendFileSync(logPath, `${JSON.stringify({ at: new Date().toISOString(), stream, line })}\n`, 'utf8')
    const sub = this.readSubsession(projectId, sessionId, subsessionId)
    if (!sub) return
    sub.log_line_count += 1
    sub.work = line.slice(0, 200) || sub.work
    this.writeSubsession(sub)
    const session = this.readSession(projectId, sessionId)
    if (session && session.active_subsession_id === subsessionId) {
      session.current_work = sub.work
      this.writeSession(session)
    }
  }

  readSubsessionLogs(
    projectId: string,
    sessionId: string,
    subsessionId: string,
    limit = LOG_TAIL_MAX,
  ): { at: string; stream: string; line: string }[] {
    const logPath = join(
      this.sessionDir(projectId, sessionId),
      'subsessions',
      `${subsessionId}.log.jsonl`,
    )
    if (!existsSync(logPath)) return []
    const lines = readFileSync(logPath, 'utf8').split('\n').filter(Boolean)
    return lines.slice(-limit).map(l => JSON.parse(l) as { at: string; stream: string; line: string })
  }

  updateSubsessionStatus(
    projectId: string,
    sessionId: string,
    subsessionId: string,
    status: JobStatus,
    patch: Partial<SubsessionDoc> = {},
  ): SubsessionDoc | null {
    const sub = this.readSubsession(projectId, sessionId, subsessionId)
    if (!sub) return null
    sub.status = status
    Object.assign(sub, patch)
    if (status === 'completed' || status === 'failed' || status === 'killed' || status === 'timeout') {
      sub.finished_at = new Date().toISOString()
    }
    this.writeSubsession(sub)
    return sub
  }

  /** Chat turns keep the same Autocode session open until the operator starts a new one. */
  keepChatSessionReady(projectId: string, sessionId: string): void {
    const session = this.readSession(projectId, sessionId)
    if (!session) return
    session.status = 'running'
    session.active_subsession_id = null
    session.current_work = 'Ready for chat'
    delete session.finished_at
    this.writeSession(session)
    const index = this.readIndex(projectId)
    index.active_session_id = sessionId
    this.writeIndex(projectId, index)
  }

  updateCliSession(
    projectId: string,
    sessionId: string,
    patch: { cli_session_id?: string | null; cli_agent?: AgentKind | null },
  ): SessionDoc | null {
    const session = this.readSession(projectId, sessionId)
    if (!session) return null
    if (patch.cli_session_id !== undefined) session.cli_session_id = patch.cli_session_id
    if (patch.cli_agent !== undefined) session.cli_agent = patch.cli_agent
    this.writeSession(session)
    return session
  }

  finalizeSessionIfIdle(projectId: string, sessionId: string, opts?: { chat?: boolean }): void {
    if (opts?.chat) {
      this.keepChatSessionReady(projectId, sessionId)
      return
    }
    const summary = this.readSessionSummary(projectId, sessionId)
    if (!summary) return
    const anyRunning = summary.subsessions.some(
      s => s.status === 'running' || s.status === 'queued',
    )
    if (anyRunning) return
    const session = this.readSession(projectId, sessionId)
    if (!session) return
    const anyFailed = summary.subsessions.some(s => s.status === 'failed' || s.status === 'timeout')
    session.status = anyFailed ? 'failed' : 'done'
    session.finished_at = new Date().toISOString()
    session.active_subsession_id = null
    session.current_work = anyFailed ? 'Session failed' : 'Session complete'
    this.writeSession(session)
    const index = this.readIndex(projectId)
    if (index.active_session_id === sessionId) {
      index.active_session_id = null
      this.writeIndex(projectId, index)
    }
  }

  listSubsessions(projectId: string, sessionId: string): SubsessionDoc[] {
    const dir = join(this.sessionDir(projectId, sessionId), 'subsessions')
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter(f => f.endsWith('.json'))
      .map(f => JSON.parse(readFileSync(join(dir, f), 'utf8')) as SubsessionDoc)
      .sort((a, b) => a.started_at.localeCompare(b.started_at))
  }

  readSessionSummary(projectId: string, sessionId: string): SessionSummary | null {
    const session = this.readSession(projectId, sessionId)
    if (!session) return null
    return {
      id: session.id,
      status: session.status,
      lead_agent: session.lead_agent,
      started_at: session.started_at,
      finished_at: session.finished_at,
      current_work: session.current_work,
      subsessions: this.listSubsessions(projectId, sessionId),
    }
  }

  listSessions(projectId: string): SessionSummary[] {
    const index = this.readIndex(projectId)
    const out: SessionSummary[] = []
    for (const id of index.session_ids) {
      const s = this.readSessionSummary(projectId, id)
      if (s) out.push(s)
    }
    return out
  }
}

export function deriveOrchestratorState(
  plans: { sessions: SessionSummary[]; status: string }[],
  jobs: { active: { status: string; agent: AgentKind }[]; queued: { status: string }[] },
): import('./types.js').OrchestratorStatus {
  const runningSubs = plans.flatMap(p =>
    p.sessions.flatMap(s => s.subsessions.filter(sub => sub.status === 'running')),
  )
  const queuedCount = jobs.queued.length
  const runningCount = jobs.active.length
  const activePlans = plans.filter(
    p => p.status === 'running' || p.sessions.some(s => s.status === 'running'),
  ).length

  let state: RunStatus = 'idle'
  if (runningCount > 0 || runningSubs.length > 0) state = 'running'
  else if (plans.some(p => p.status === 'failed')) state = 'failed'
  else if (plans.some(p => p.status === 'done')) state = 'done'

  const lead = runningSubs[0]?.agent ?? jobs.active[0]?.agent ?? null
  const currentWork = runningSubs.map(s => `${s.agent} · ${s.phase_title} — ${s.work}`).slice(0, 6)

  return {
    state,
    lead_agent: lead,
    active_plans: activePlans,
    running_agents: runningCount,
    queued_agents: queuedCount,
    current_work: currentWork.length ? currentWork : ['No agents running'],
  }
}
