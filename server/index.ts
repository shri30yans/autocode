import { createServer } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { WebSocketServer, type WebSocket as WsSocket } from 'ws'
import { v4 as uuid } from 'uuid'
import { JobQueue } from './queue.js'
import { parseAgentOutput } from './cli/agents/registry.js'
import { agentModelCatalog, resolveJobModel } from '../lib/agent-model.js'
import { parseLogLines } from '../lib/log-line.js'
import { AgentRunner, probeAgent } from './runner.js'
import { deriveOrchestratorState } from './sessions.js'
import { PlanStore, loadConfig } from './store.js'
import { listWorkflowTemplates } from './templates.js'
import { resolveUiRoot } from './paths.js'
import { resolveAgentPromptFile } from './agentPrompts.js'
import { openEditor, openWorkspaceFile } from './editors.js'
import { pickFolder } from './pickFolder.js'
import { WorkspaceStore } from './workspace.js'
import { parseComposePrompt, resolveComposeRefs } from './compose.js'
import { scanAgentSkills, findSkillByName, readSkillBody } from './skills/scan.js'
import { syncBundledSkillsToWorkspace } from './syncSkills.js'
import { searchWorkspaceFiles } from './workspaceFiles.js'
import { clearDaemonState, writeDaemonState } from './daemonState.js'
import { HarnessStore } from './harnessStore.js'
import { MemoryStore } from './memoryStore.js'
import { listAgentNodes, resolveRunnableAgent, getAgentNode, isAgentNode, isCheckNode, getCheckNode, getNode, resolveRunnableStep, listStepNodes } from './workflow.js'
import { runCheckCommands } from './checkRunner.js'
import { parseHarnessRole, roleForPhaseId, type HarnessRole } from '../lib/harness.js'
import { resolveStoredCliSession } from './cli/session.js'
import { buildWorkspaceStackProfile } from '../lib/guidance/profile.js'
import type {
  AgentJob,
  AgentKind,
  AgentProbeResult,
  AgentViewPayload,
  EditorKind,
  ExecutionConfig,
  LogEvent,
  PlanAgentView,
  SpecFile,
} from './types.js'

const AGENT_ROTATION: AgentKind[] = ['claude', 'cursor', 'codex', 'opencode']

function alternateAgent(current: AgentKind): AgentKind {
  const idx = AGENT_ROTATION.indexOf(current)
  return AGENT_ROTATION[(idx + 1) % AGENT_ROTATION.length] ?? 'claude'
}

const __dirname = dirname(fileURLToPath(import.meta.url))
const uiRoot = resolveUiRoot(__dirname)
const config = loadConfig(uiRoot)
if (process.env.AUTOCODE_PORT) {
  const portOverride = Number(process.env.AUTOCODE_PORT)
  if (Number.isFinite(portOverride) && portOverride > 0) config.port = portOverride
}
const workspace = new WorkspaceStore(config.repoRoot)
const bundledSkillsRoot = join(uiRoot, 'skills')
const bundledTemplatesRoot = join(uiRoot, 'templates')

const harnessStore = new HarnessStore(() => workspace.requireActiveFolder())
const memoryStore = new MemoryStore(() => workspace.requireActiveFolder(), harnessStore)
const store = new PlanStore(
  config,
  () => workspace.requireActiveFolder(),
  bundledSkillsRoot,
  () => {
    try {
      workspace.requireActiveFolder()
      return memoryStore.promptExcerpt()
    } catch {
      return null
    }
  },
)

function activateWorkspace(folder: string): void {
  syncBundledSkillsToWorkspace(folder, bundledSkillsRoot)
  const harness = new HarnessStore(() => folder)
  harness.read()
  const memory = new MemoryStore(() => folder, harness)
  memory.read()
}

const initialWorkspace = workspace.load().activeFolder
if (initialWorkspace) activateWorkspace(initialWorkspace)

const clients = new Set<WsSocket>()
const logBuffer: LogEvent[] = []

function broadcast(event: LogEvent): void {
  logBuffer.unshift(event)
  if (logBuffer.length > 500) logBuffer.length = 500
  const payload = JSON.stringify(event)
  for (const ws of clients) {
    if (ws.readyState === ws.OPEN) ws.send(payload)
  }
}

function listPlanViews(): PlanAgentView[] {
  if (!workspace.load().activeFolder) return []
  return store.listPlans().map(p => {
    const detail = store.getPlanDetail(p.id)
    return {
      id: detail.id,
      title: detail.title,
      intent: detail.intent,
      status: detail.status,
      lead_agent: detail.lead_agent,
      current_phase: detail.current_phase,
      active_session_id: detail.active_session_id,
      sessions: detail.sessions,
    }
  })
}

function buildAgentView(jobSnapshot: ReturnType<JobQueue['getSnapshot']>): AgentViewPayload {
  const plans = listPlanViews()
  return {
    orchestrator: deriveOrchestratorState(plans, jobSnapshot),
    plans,
    jobs: { active: jobSnapshot.active, queued: jobSnapshot.queued },
    workspace: workspace.load(),
  }
}

function broadcastAgentView(): void {
  broadcast({ type: 'agent_view', view: buildAgentView(queue.getSnapshot()) })
}

function broadcastPlan(planId: string): void {
  broadcast({ type: 'plan_updated', planId })
  broadcastAgentView()
}

const jobSubsessionMap = new Map<string, { projectId: string; sessionId: string; subsessionId: string }>()

const agentRunner = new AgentRunner(config, (jobId, stream, line) => {
  const ref = jobSubsessionMap.get(jobId)
  if (ref) {
    store.sessions.appendSubsessionLog(ref.projectId, ref.sessionId, ref.subsessionId, stream, line)
  }
  broadcast({
    type: 'job_log',
    jobId,
    subsessionId: ref?.subsessionId,
    stream,
    line,
  })
}, () => workspace.requireActiveFolder())

async function startChatJob(
  planId: string,
  role: HarnessRole = 'planner',
  newSession = false,
): Promise<AgentJob> {
  if (queue.hasActiveForPlan(planId)) {
    throw new Error('An agent is already running for this session')
  }
  const resolved = harnessStore.resolve(role, config)
  const meta = store.readMeta(planId)
  const session = newSession
    ? store.sessions.createSession(planId, resolved.agent, meta.intent || meta.title)
    : store.sessions.getOrCreateActiveSession(planId, resolved.agent, meta.intent || meta.title)
  if (newSession) {
    store.sessions.updateCliSession(planId, session.id, {
      cli_session_id: null,
      cli_agent: null,
    })
  }

  const job: AgentJob = {
    id: uuid(),
    planId,
    sessionId: session.id,
    subsessionId: '',
    phaseId: 'chat',
    agent: resolved.agent,
    status: 'queued',
    enqueuedAt: new Date().toISOString(),
    chat: true,
    harness_role: role,
    ...(resolved.model ? { model: resolved.model } : {}),
  }

  const sub = store.sessions.createSubsession({
    projectId: planId,
    sessionId: session.id,
    jobId: job.id,
    agent: resolved.agent,
    phaseId: 'chat',
    phaseTitle: `Chat · ${role}`,
    kind: 'orchestrator',
  })
  job.subsessionId = sub.id
  jobSubsessionMap.set(job.id, { projectId: planId, sessionId: session.id, subsessionId: sub.id })

  if (meta.status === 'draft') {
    meta.status = 'ready'
    store.writeMeta(meta)
  }

  queue.enqueue(job)
  broadcast({ type: 'job_status', job })
  return job
}

async function startPhaseJob(
  planId: string,
  phaseId?: string,
  roleOverride?: HarnessRole,
  newSession = false,
  scrutiny = false,
  agentOverride?: AgentKind,
): Promise<AgentJob> {
  if (queue.hasActiveForPlan(planId)) {
    throw new Error('A job is already running for this plan')
  }
  const meta = store.readMeta(planId)
  const execution = store.readExecution(planId)
  const rawNodeId = phaseId ?? meta.current_phase
  const { stepNodeId, isCheck } = resolveRunnableStep(execution.workflow, rawNodeId)
  const stepNode = getNode(execution.workflow, stepNodeId)
  const agentNode = isAgentNode(stepNode) ? stepNode : undefined
  const nodeRole = agentNode?.role
  const nodeMode = agentNode?.mode
  const role = scrutiny ? 'scrutiny' : roleOverride ?? roleForPhaseId(stepNodeId, nodeRole, nodeMode)
  const resolved = harnessStore.resolve(role, config)
  const agent = agentOverride ?? resolved.agent
  const phase = store.getPhase(execution, stepNodeId)

  const session = newSession
    ? store.sessions.createSession(planId, meta.lead_agent, meta.intent)
    : store.sessions.getOrCreateActiveSession(planId, meta.lead_agent, meta.intent)

  const job: AgentJob = {
    id: uuid(),
    planId,
    sessionId: session.id,
    subsessionId: '',
    phaseId: stepNodeId,
    agent,
    status: 'queued',
    enqueuedAt: new Date().toISOString(),
    scrutiny,
    harness_role: role,
    check: isCheck,
    ...(resolved.model && !isCheck ? { model: resolved.model } : {}),
  }

  const sub = store.sessions.createSubsession({
    projectId: planId,
    sessionId: session.id,
    jobId: job.id,
    agent,
    phaseId: phase.id,
    phaseTitle: isCheck
      ? `Check · ${phase.title}`
      : scrutiny
        ? `Scrutiny · ${phase.title}`
        : phase.title,
    kind: phase.id === 'spec' && !scrutiny ? 'orchestrator' : 'subagent',
  })
  job.subsessionId = sub.id
  jobSubsessionMap.set(job.id, { projectId: planId, sessionId: session.id, subsessionId: sub.id })

  if (!scrutiny) {
    store.markPhaseRunning(meta, execution, stepNodeId)
  }
  store.appendMessage(
    planId,
    'system',
    `Session ${session.id.slice(0, 8)} · ${isCheck ? 'check' : scrutiny ? 'scrutiny' : phase.title} · ${isCheck ? stepNodeId : agent}`,
  )
  broadcastPlan(planId)

  queue.enqueue(job)
  broadcast({ type: 'job_status', job })
  return job
}

function maybeAutoAdvance(planId: string, meta: import('./types.js').PlanMeta, execution: ExecutionConfig): void {
  if (!execution.auto_advance || meta.status !== 'running') return
  const current = execution.workflow.nodes.find(n => n.id === meta.current_phase)
  if (!current || (current.status !== 'pending' && current.status !== 'running')) return
  if (!isAgentNode(current) && !isCheckNode(current)) return
  setTimeout(() => {
    void startPhaseJob(planId, meta.current_phase).catch(() => {})
  }, 500)
}

async function executeJob(job: AgentJob): Promise<void> {
  const controller = new AbortController()
  queue.registerAbort(job.id, controller)
  const meta = store.readMeta(job.planId)
  const execution = store.readExecution(job.planId)
  const ws = workspace.requireActiveFolder()
  const sessionDoc = store.sessions.readSession(job.planId, job.sessionId)
  const stepNode = getNode(execution.workflow, job.phaseId)
  const agentNode = isAgentNode(stepNode) ? stepNode : undefined
  const prompt = job.chat
    ? store.buildChatPrompt(meta, job.agent)
    : store.buildPhasePrompt(meta, execution, job.phaseId, ws, job.scrutiny, agentNode)
  const cliSessionId =
    sessionDoc?.cli_agent === job.agent ? (sessionDoc.cli_session_id ?? null) : null

  store.sessions.updateSubsessionStatus(job.planId, job.sessionId, job.subsessionId, 'running', {
    work: job.check
      ? `Check ${job.phaseId}…`
      : job.chat
        ? 'Chat…'
        : job.scrutiny
          ? `Scrutiny ${job.phaseId}…`
          : `Running ${job.phaseId}…`,
  })

  try {
    let exitCode: number
    if (job.check) {
      const checkNode = getCheckNode(execution.workflow, job.phaseId)
      const result = await runCheckCommands(ws, checkNode.commands, controller.signal)
      for (const line of result.output.split(/\r?\n/)) {
        if (line) {
          store.sessions.appendSubsessionLog(job.planId, job.sessionId, job.subsessionId, 'stdout', line)
          broadcast({
            type: 'job_log',
            jobId: job.id,
            subsessionId: job.subsessionId,
            stream: 'stdout',
            line,
          })
        }
      }
      exitCode = result.exitCode
    } else {
      exitCode =
        (await agentRunner.runJob(
          job,
          prompt,
          controller.signal,
          config.maxRuntimeMinutes * 60 * 1000,
          cliSessionId,
          job.model ?? null,
        )) ?? 1
    }
    job.exitCode = exitCode
    if (job.status === 'timeout' || job.status === 'killed') {
      store.sessions.updateSubsessionStatus(job.planId, job.sessionId, job.subsessionId, job.status, {
        exit_code: exitCode,
        error: job.error,
      })
      return
    }

    if (job.chat) {
      if (exitCode !== 0) {
        job.status = 'failed'
        job.error = job.error ?? `Chat exited with code ${exitCode}`
        store.sessions.updateSubsessionStatus(job.planId, job.sessionId, job.subsessionId, 'failed', {
          exit_code: exitCode,
          error: job.error,
        })
      } else {
        const logs = store.sessions.readSubsessionLogs(
          job.planId,
          job.sessionId,
          job.subsessionId,
          500,
        )
        const storedCli = resolveStoredCliSession(
          job.agent,
          logs.map(l => l.line),
          cliSessionId,
        )
        if (storedCli) {
          store.sessions.updateCliSession(job.planId, job.sessionId, storedCli)
        }
        const parsed = parseAgentOutput(parseLogLines(logs), job.agent)
        if (!parsed.reply) {
          job.status = 'failed'
          job.error = 'Agent produced no parseable reply'
          store.sessions.updateSubsessionStatus(job.planId, job.sessionId, job.subsessionId, 'failed', {
            exit_code: exitCode,
            error: job.error,
            work: 'Chat failed',
          })
        } else {
          job.status = 'completed'
          store.sessions.updateSubsessionStatus(job.planId, job.sessionId, job.subsessionId, 'completed', {
            exit_code: exitCode,
            work: 'Chat done',
          })
          store.appendMessage(
            job.planId,
            'assistant',
            parsed.reply,
            undefined,
            job.subsessionId,
            parsed.meta,
          )
          store.syncTitleFromSpec(store.readMeta(job.planId))
        }
      }
      return
    }

    if (job.scrutiny) {
      if (exitCode !== 0) {
        job.status = 'failed'
        job.error = job.error ?? `Scrutiny exited with code ${exitCode}`
        store.sessions.updateSubsessionStatus(job.planId, job.sessionId, job.subsessionId, 'failed', {
          exit_code: exitCode,
          error: job.error,
        })
        store.appendMessage(job.planId, 'system', `Scrutiny failed (exit ${exitCode})`)
      } else {
        store.sessions.updateSubsessionStatus(job.planId, job.sessionId, job.subsessionId, 'completed', {
          exit_code: exitCode,
          work: `Scrutiny done: ${job.phaseId}`,
        })
        store.appendMessage(job.planId, 'system', `Scrutiny finished ${job.phaseId}`)
      }
      return
    }

    if (exitCode !== 0) {
      job.status = 'failed'
      job.error = job.error ?? `Process exited with code ${exitCode}`
      const { meta: updatedMeta, execution: updatedExec } = store.tryCompletePhase(
        meta,
        execution,
        job.phaseId,
        exitCode,
      )
      store.sessions.updateSubsessionStatus(job.planId, job.sessionId, job.subsessionId, 'failed', {
        exit_code: exitCode,
        error: job.error,
        work: `Failed: ${job.phaseId}`,
      })
      store.appendMessage(job.planId, 'system', `Phase failed (exit ${exitCode})`)

      const policy = updatedExec.stuck_policy
      if (policy === 'pause') {
        store.setPlanStatus(job.planId, 'paused')
      } else if (policy === 'scrutiny') {
        void startPhaseJob(job.planId, job.phaseId, undefined, false, true).catch(() => {})
      } else if (policy === 'switch_agent') {
        void startPhaseJob(job.planId, job.phaseId, undefined, false, false, alternateAgent(job.agent)).catch(
          () => {},
        )
      }
      return
    }

    store.sessions.updateSubsessionStatus(job.planId, job.sessionId, job.subsessionId, 'completed', {
      exit_code: exitCode,
      work: `Done: ${job.phaseId}`,
    })
    const { meta: updatedMeta, execution: updatedExec } = store.tryCompletePhase(
      meta,
      execution,
      job.phaseId,
      exitCode,
    )
    store.appendMessage(job.planId, 'system', `Phase finished ${job.phaseId}`)

    if (job.phaseId === 'spec') {
      store.syncTitleFromSpec(updatedMeta)
    }

    if (updatedExec.scrutiny.trigger === 'after_phase') {
      void startPhaseJob(job.planId, job.phaseId, undefined, false, true).catch(() => {})
      return
    }

    if (updatedMeta.status === 'done') {
      store.appendMessage(job.planId, 'system', 'Plan complete.')
      store.sessions.finalizeSessionIfIdle(job.planId, job.sessionId)
    } else {
      maybeAutoAdvance(job.planId, updatedMeta, updatedExec)
    }
  } finally {
    queue.clearAbort(job.id)
    jobSubsessionMap.delete(job.id)
    store.sessions.finalizeSessionIfIdle(job.planId, job.sessionId, { chat: job.chat })
    broadcast({ type: 'job_status', job })
    broadcastPlan(job.planId)
  }
}

const queue = new JobQueue(config.concurrency, executeJob)

const app = express()
app.use(express.json())

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, name: 'autocode', pid: process.pid, port: config.port })
})

app.get('/api/daemon/status', (_req, res) => {
  const snap = queue.getSnapshot()
  res.json({
    pid: process.pid,
    port: config.port,
    api: `http://127.0.0.1:${config.port}`,
    kill_switch: queue.isKillSwitchActive(),
    workspace: workspace.load(),
    jobs: { active: snap.active.length, queued: snap.queued.length },
    started_at: serverStartedAt,
  })
})

app.post('/api/daemon/shutdown', (_req, res) => {
  res.json({ ok: true })
  void gracefulShutdown('api')
})

app.get('/api/agent-view', (_req, res) => {
  res.json(buildAgentView(queue.getSnapshot()))
})

app.get('/api/plans', (_req, res) => {
  if (!workspace.load().activeFolder) {
    res.json([])
    return
  }
  res.json(store.listPlans())
})

app.get('/api/plans/:id', (req, res) => {
  try {
    res.json(store.getPlanDetail(req.params.id))
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.delete('/api/plans/:id', (req, res) => {
  try {
    workspace.requireActiveFolder()
    const planId = req.params.id
    if (queue.hasRunningForPlan(planId)) {
      res.status(409).json({ error: 'An agent is running for this session. Stop it before deleting.' })
      return
    }
    queue.removeQueuedForPlan(planId)
    store.deletePlan(planId)
    broadcastAgentView()
    res.json({ ok: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const status = message.includes('not found') ? 404 : 400
    res.status(status).json({ error: message })
  }
})

app.get('/api/plans/:id/sessions/:sessionId/subsessions/:subId/logs', (req, res) => {
  try {
    res.json(
      store.sessions.readSubsessionLogs(req.params.id, req.params.sessionId, req.params.subId, 200),
    )
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/workspace/prompts', (req, res) => {
  try {
    const agent = req.query.agent as AgentKind
    if (!agent || !config.agents[agent]) {
      res.status(400).json({ error: 'agent query required (claude | cursor | codex | opencode)' })
      return
    }
    const ws = workspace.requireActiveFolder()
    res.json(resolveAgentPromptFile(ws, agent))
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/workspace/open-file', (req, res) => {
  try {
    const ws = workspace.requireActiveFolder()
    const { agent } = req.body as { agent: AgentKind }
    if (!agent || !config.agents[agent]) {
      res.status(400).json({ error: 'agent required (claude | cursor | codex | opencode)' })
      return
    }
    const promptFile = resolveAgentPromptFile(ws, agent)
    const launched = openWorkspaceFile(promptFile.absolute_path)
    res.json({ ...promptFile, ...launched })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/skills', (req, res) => {
  try {
    const agent = req.query.agent as AgentKind
    if (!agent || !config.agents[agent]) {
      res.status(400).json({ error: 'agent query required (claude | cursor | codex | opencode)' })
      return
    }
    const ws = workspace.load().activeFolder
    const scanned = scanAgentSkills(agent, ws, bundledSkillsRoot)
    res.json({ agent, ...scanned })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/skills/:name', (req, res) => {
  try {
    const agent = req.query.agent as AgentKind
    if (!agent || !config.agents[agent]) {
      res.status(400).json({ error: 'agent query required' })
      return
    }
    const ws = workspace.load().activeFolder
    const skill = findSkillByName(agent, req.params.name, ws, bundledSkillsRoot)
    if (!skill) {
      res.status(404).json({ error: `Skill not found: ${req.params.name}` })
      return
    }
    res.json({ ...skill, body: readSkillBody(skill.path) })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/workspace/files', (req, res) => {
  try {
    const ws = workspace.requireActiveFolder()
    const q = typeof req.query.q === 'string' ? req.query.q : ''
    const limit = Math.min(Number(req.query.limit) || 30, 50)
    res.json(searchWorkspaceFiles(ws, q, limit))
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.put('/api/plans/:id/spec/:file', (req, res) => {
  try {
    const file = req.params.file as SpecFile
    if (!['requirements.md', 'design.md', 'tasks.md'].includes(file)) {
      res.status(400).json({ error: 'file must be requirements.md, design.md, or tasks.md' })
      return
    }
    const { content } = req.body as { content: string }
    if (typeof content !== 'string') {
      res.status(400).json({ error: 'content required' })
      return
    }
    store.writeSpecFile(req.params.id, file, content)
    broadcastPlan(req.params.id)
    res.json({ ok: true })
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/plans/:id/execution', (req, res) => {
  try {
    res.json(store.readExecution(req.params.id))
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/plans/:id/execution/yaml', (req, res) => {
  try {
    res.json({ yaml: store.readExecutionYaml(req.params.id) })
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.put('/api/plans/:id/execution/yaml', (req, res) => {
  try {
    const { yaml: rawYaml } = req.body as { yaml: string }
    if (typeof rawYaml !== 'string' || !rawYaml.trim()) {
      res.status(400).json({ error: 'yaml string required' })
      return
    }
    const execution = store.writeExecutionYaml(req.params.id, rawYaml)
    broadcastPlan(req.params.id)
    res.json(execution)
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.put('/api/plans/:id/execution', (req, res) => {
  try {
    const execution = req.body as ExecutionConfig
    if (!execution?.workflow?.nodes?.length) {
      res.status(400).json({ error: 'execution.workflow.nodes required' })
      return
    }
    store.writeExecution(req.params.id, execution)
    broadcastPlan(req.params.id)
    res.json(execution)
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/plans/:id/workflow/nodes/:nodeId/preview', (req, res) => {
  try {
    const ws = workspace.requireActiveFolder()
    res.json(store.buildNodePreview(req.params.id, req.params.nodeId, ws))
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/workflows', (_req, res) => {
  try {
    const ws = workspace.load().activeFolder
    const catalog = listWorkflowTemplates(ws)
    res.json(catalog)
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/sessions', (req, res) => {
  try {
    workspace.requireActiveFolder()
    const { title, workflow } = req.body as { title?: string; workflow?: string }
    const planner = harnessStore.resolve('planner', config)
    const meta = store.createSession({ agent: planner.agent, title, workflow })
    broadcastPlan(meta.id)
    res.json(meta)
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/spawn', async (req, res) => {
  try {
    const ws = workspace.requireActiveFolder()
    const { prompt, role: roleRaw } = req.body as { prompt: string; role: string }
    if (!prompt?.trim()) {
      res.status(400).json({ error: 'prompt required' })
      return
    }
    if (!roleRaw?.trim()) {
      res.status(400).json({ error: 'role required (planner | implement | verify | scrutiny)' })
      return
    }
    const role = parseHarnessRole(roleRaw)
    const resolved = harnessStore.resolve(role, config)
    const logs: { stream: 'stdout' | 'stderr'; line: string }[] = []
    const spawnRunner = new AgentRunner(
      config,
      (_jobId, stream, line) => {
        logs.push({ stream, line })
      },
      () => ws,
    )
    const job: AgentJob = {
      id: uuid(),
      planId: '__spawn__',
      sessionId: '',
      subsessionId: '',
      phaseId: 'spawn',
      agent: resolved.agent,
      status: 'running',
      enqueuedAt: new Date().toISOString(),
      harness_role: role,
      ...(resolved.model ? { model: resolved.model } : {}),
    }
    const exitCode = await spawnRunner.runJob(
      job,
      prompt.trim(),
      new AbortController().signal,
      config.maxRuntimeMinutes * 60 * 1000,
      null,
      resolved.model ?? null,
    )
    const parsed = parseAgentOutput(parseLogLines(logs), resolved.agent)
    if (exitCode !== 0) {
      res.status(500).json({
        error: parsed.reply ?? `Agent exited with code ${exitCode}`,
        exit_code: exitCode,
        meta: parsed.meta,
      })
      return
    }
    if (!parsed.reply) {
      res.status(500).json({ error: 'Agent produced no parseable reply', exit_code: exitCode })
      return
    }
    res.json({ reply: parsed.reply, exit_code: exitCode, meta: parsed.meta })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/plans/:id/chat', async (req, res) => {
  try {
    const ws = workspace.requireActiveFolder()
    const { prompt, new_session, role: roleRaw } = req.body as {
      prompt: string
      new_session?: boolean
      role?: string
    }
    if (!prompt?.trim()) {
      res.status(400).json({ error: 'prompt required' })
      return
    }
    const role = roleRaw?.trim() ? parseHarnessRole(roleRaw) : 'planner'
    const resolved = harnessStore.resolve(role, config)
    const parsed = parseComposePrompt(prompt.trim())
    const refs = resolveComposeRefs(resolved.agent, ws, bundledSkillsRoot, parsed)
    const message = store.appendMessage(req.params.id, 'user', parsed.text, refs)
    const job = await startChatJob(req.params.id, role, new_session ?? false)
    broadcastPlan(req.params.id)
    res.json({ message, job, harness_role: role, agent: resolved.agent, model: resolved.model })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/plans/:id/messages', (req, res) => {
  try {
    const { text } = req.body as { text: string }
    if (!text?.trim()) {
      res.status(400).json({ error: 'text required' })
      return
    }
    const msg = store.appendMessage(req.params.id, 'user', text.trim())
    broadcastPlan(req.params.id)
    res.json(msg)
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/plans/:id/execute', async (req, res) => {
  try {
    const { phase, role: roleRaw, new_session } = req.body as {
      phase?: string
      role?: string
      new_session?: boolean
    }
    const role = roleRaw?.trim() ? parseHarnessRole(roleRaw) : undefined
    const job = await startPhaseJob(req.params.id, phase, role, new_session ?? false, false)
    res.json(job)
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/workspace', (_req, res) => {
  const state = workspace.load()
  res.json({ ...state, repoRoot: config.repoRoot })
})

app.get('/api/workspace/stack', (_req, res) => {
  try {
    const ws = workspace.requireActiveFolder()
    const profile = buildWorkspaceStackProfile(bundledTemplatesRoot, ws)
    res.json({ workspace: ws, templates_root: bundledTemplatesRoot, profile })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/workspace/open-path', (req, res) => {
  try {
    const ws = workspace.requireActiveFolder()
    const { path: rawPath } = req.body as { path?: string }
    if (!rawPath?.trim()) {
      res.status(400).json({ error: 'path required' })
      return
    }
    const abs = resolve(rawPath.trim())
    const wsNorm = resolve(ws)
    const templatesNorm = resolve(bundledTemplatesRoot)
    const allowed =
      abs === wsNorm ||
      abs.startsWith(wsNorm + (process.platform === 'win32' ? '\\' : '/')) ||
      abs.startsWith(templatesNorm + (process.platform === 'win32' ? '\\' : '/'))
    if (!allowed) {
      res.status(400).json({ error: 'path must be under workspace or bundled templates' })
      return
    }
    const launched = openWorkspaceFile(abs)
    res.json({ absolute_path: abs, ...launched })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/workspace/harness', (_req, res) => {
  try {
    workspace.requireActiveFolder()
    const harness = harnessStore.read()
    const catalogs: Record<AgentKind, ReturnType<typeof agentModelCatalog>> = {} as Record<
      AgentKind,
      ReturnType<typeof agentModelCatalog>
    >
    for (const kind of AGENT_ROTATION) {
      if (config.agents[kind]) catalogs[kind] = agentModelCatalog(kind, config.agents[kind])
    }
    res.json({ harness, catalogs })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.put('/api/workspace/harness', (req, res) => {
  try {
    workspace.requireActiveFolder()
    const harness = harnessStore.write(req.body)
    res.json(harness)
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/workspace/memory', (_req, res) => {
  try {
    workspace.requireActiveFolder()
    res.json({
      enabled: memoryStore.isEnabled(),
      path: memoryStore.filePath(),
      content: memoryStore.read(),
    })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.put('/api/workspace/memory', (req, res) => {
  try {
    workspace.requireActiveFolder()
    const { content } = req.body as { content: string }
    memoryStore.write(content)
    res.json({ ok: true })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/workspace/memory/append', (req, res) => {
  try {
    workspace.requireActiveFolder()
    const { text } = req.body as { text: string }
    memoryStore.append(text)
    res.json({ ok: true })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/workspace/pick', (_req, res) => {
  try {
    const chosen = pickFolder(workspace.pickerInitialPath())
    if (!chosen) {
      res.json({ cancelled: true })
      return
    }
    const state = workspace.setActiveFolder(chosen)
    activateWorkspace(state.activeFolder!)
    broadcastAgentView()
    res.json({ ...state, repoRoot: config.repoRoot, cancelled: false })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/workspace', (req, res) => {
  try {
    const { folder } = req.body as { folder: string }
    if (!folder?.trim()) {
      res.status(400).json({ error: 'folder required' })
      return
    }
    const state = workspace.setActiveFolder(folder.trim())
    activateWorkspace(state.activeFolder!)
    broadcastAgentView()
    res.json({ ...state, repoRoot: config.repoRoot })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.post('/api/editors/open', (req, res) => {
  try {
    const { editor } = req.body as { editor: EditorKind }
    const valid: EditorKind[] = ['vscode', 'cursor', 'intellij', 'opencode']
    if (!editor || !valid.includes(editor)) {
      res.status(400).json({ error: 'editor required (vscode | cursor | intellij | opencode)' })
      return
    }
    const folder = workspace.requireActiveFolder()
    const launched = openEditor(editor, folder)
    res.json({ ok: true, folder, ...launched })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) })
  }
})

app.get('/api/agents/probe', async (_req, res) => {
  const results: AgentProbeResult[] = []
  for (const kind of AGENT_ROTATION) {
    if (config.agents[kind]) {
      results.push(await probeAgent(kind, config.agents[kind]))
    }
  }
  res.json(results)
})

app.get('/api/agents/models', (req, res) => {
  const agent = req.query.agent as AgentKind
  if (!agent || !config.agents[agent]) {
    res.status(400).json({ error: 'agent query required (claude | cursor | codex | opencode)' })
    return
  }
  res.json(agentModelCatalog(agent, config.agents[agent]))
})

app.get('/api/agents/guide', (_req, res) => {
  res.json({
    claude: {
      label: 'Claude',
      best_for: ['Specification', 'Review', 'Verify summaries'],
      avoid: ['Heavy refactors when Cursor is available'],
    },
    cursor: {
      label: 'Cursor',
      best_for: ['Implementation', 'Repo edits', 'Git'],
      avoid: ['Long read-only audits'],
    },
    codex: {
      label: 'Codex',
      best_for: ['Autonomous implementation', 'Large diffs'],
      avoid: ['Interactive back-and-forth'],
    },
    opencode: {
      label: 'OpenCode',
      best_for: ['Terminal agent runs', 'Open-source CLI workflows', 'Scriptable automation'],
      avoid: ['GUI-first editing'],
    },
    workspace: workspace.load(),
  })
})

app.get('/api/jobs', (_req, res) => {
  res.json(queue.getSnapshot())
})

app.get('/api/jobs/:id', (req, res) => {
  const job = queue.findJob(req.params.id)
  if (!job) {
    res.status(404).json({ error: 'Job not found' })
    return
  }
  res.json(job)
})

app.post('/api/kill', (req, res) => {
  const on = (req.body as { active?: boolean }).active !== false
  queue.setKillSwitch(on)
  if (on) agentRunner.killAll()
  broadcast({ type: 'kill_switch', active: on })
  broadcastAgentView()
  res.json({ killSwitch: on })
})

app.post('/api/kill/reset', (_req, res) => {
  queue.setKillSwitch(false)
  broadcast({ type: 'kill_switch', active: false })
  broadcastAgentView()
  res.json({ killSwitch: false })
})

const clientDist = join(uiRoot, 'dist/client')
app.use(express.static(clientDist))
app.get('*', (_req, res) => {
  res.sendFile(join(clientDist, 'index.html'), err => {
    if (err) res.status(404).send('Run npm run dev or npm run build')
  })
})

const server = createServer(app)
const wss = new WebSocketServer({ server, path: '/ws' })

wss.on('connection', ws => {
  clients.add(ws)
  ws.send(JSON.stringify({ type: 'agent_view', view: buildAgentView(queue.getSnapshot()) }))
  for (const event of [...logBuffer].reverse().slice(-80)) {
    ws.send(JSON.stringify(event))
  }
  ws.on('close', () => clients.delete(ws))
})

const port = config.port
const serverStartedAt = new Date().toISOString()
let shuttingDown = false

function gracefulShutdown(reason: string): void {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`Autocode shutting down (${reason})`)
  queue.setKillSwitch(true)
  agentRunner.killAll()
  for (const ws of clients) {
    if (ws.readyState === ws.OPEN) ws.close()
  }
  server.close(() => {
    clearDaemonState(config.repoRoot)
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'))
process.on('SIGINT', () => gracefulShutdown('SIGINT'))

server.listen(port, '127.0.0.1', () => {
  writeDaemonState(config.repoRoot, {
    pid: process.pid,
    port,
    api: `http://127.0.0.1:${port}`,
    started_at: serverStartedAt,
  })
  console.log(`Autocode → http://127.0.0.1:${port}`)
  const ws = workspace.load()
  if (ws.activeFolder) {
    console.log(`Plans: ${store.plansRoot()}`)
  } else {
    console.log('No workspace selected — pick a folder in the UI or `autocode workspace use <path>`')
  }
})
