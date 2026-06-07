import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import yaml from 'js-yaml'
import { v4 as uuid } from 'uuid'
import { listWorkflowTemplates, loadWorkflowTemplate } from './templates.js'
import type {
  AgentKind,
  AutocodeConfig,
  ExecutionConfig,
  ExecutionPhase,
  MessageEntry,
  MessageRef,
  PlanDetail,
  PlanMeta,
  PlanSpec,
  PlanSummary,
  SpecFile,
} from './types.js'
import { collectRefsFromMessages, formatRefsBlock } from './refs.js'
import {
  formatAutocodePlannerSkill,
  formatAutocodeSessionHeader,
} from './autocodeSkills.js'
import { findSkillByName, readSkillBody } from './skills/scan.js'
import { SessionStore } from './sessions.js'
import {
  agentNodeAsPhase,
  getAgentNode,
  getNode,
  isLoopNode,
  isStepNode,
  listAgentNodes,
  listStepNodes,
  normalizeExecution,
  resetLoopBody,
  resolveNextAfterAgentComplete,
  resolveRunnableAgent,
  stepNodeAsPhase,
  updateNodeStatus,
  validateWorkflow,
} from './workflow.js'
import { modeForNode, modeInstruction } from '../lib/workflow-modes.js'
import { assertNever } from '../lib/exhaustive.js'
import { composeAgentGuidance } from '../lib/guidance/compose.js'

import { normalizeAgentModelFields } from '../lib/agent-model.js'
import { resolveUiRoot } from './paths.js'

export function loadConfig(uiRoot: string): AutocodeConfig {
  const configPath = join(uiRoot, 'config.json')
  const examplePath = join(uiRoot, 'config.example.json')
  const raw = readFileSync(existsSync(configPath) ? configPath : examplePath, 'utf8')
  const parsed = JSON.parse(raw) as AutocodeConfig
  parsed.repoRoot = resolve(uiRoot, parsed.repoRoot)
  for (const kind of Object.keys(parsed.agents) as AgentKind[]) {
    const agent = parsed.agents[kind]
    if (!agent) continue
    const fields = normalizeAgentModelFields({
      modelFlag: agent.modelFlag,
      defaultModel: agent.defaultModel,
      models: agent.models,
    })
    agent.defaultModel = fields.defaultModel
    agent.models = fields.models
  }
  return parsed
}

export { resolveUiRoot } from './paths.js'

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
}

function appendMemoryBlock(parts: string[], memory: string | null): void {
  if (memory) parts.push(['## Workspace memory', memory].join('\n\n'))
}

export class PlanStore {
  readonly config: AutocodeConfig
  readonly sessions: SessionStore
  readonly bundledSkillsRoot: string
  private readonly getWorkspace: () => string
  private readonly getMemoryExcerpt: () => string | null

  constructor(
    config: AutocodeConfig,
    getWorkspace: () => string,
    bundledSkillsRoot: string,
    getMemoryExcerpt: () => string | null = () => null,
  ) {
    this.config = config
    this.getWorkspace = getWorkspace
    this.bundledSkillsRoot = bundledSkillsRoot
    this.getMemoryExcerpt = getMemoryExcerpt
    this.sessions = new SessionStore(id => this.planDir(id))
  }

  /** Bundled templates: languages/{id}/{mode}.md, design/{id}/ui.md */
  get templatesRoot(): string {
    return join(dirname(this.bundledSkillsRoot), 'templates')
  }

  plansRoot(): string {
    return join(this.getWorkspace(), 'autocode', 'plans')
  }

  planDir(id: string): string {
    return join(this.plansRoot(), id)
  }

  listPlans(): PlanSummary[] {
    const root = this.plansRoot()
    if (!existsSync(root)) return []
    const dirs = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory())
    const out: PlanSummary[] = []
    for (const d of dirs) {
      try {
        const meta = this.readMeta(d.name)
        out.push({
          id: meta.id,
          title: meta.title,
          intent: meta.intent,
          status: meta.status,
          lead_agent: meta.lead_agent,
          current_phase: meta.current_phase,
          updated_at: meta.updated_at,
        })
      } catch {
        // skip invalid plan folders
      }
    }
    return out.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  }

  readMeta(id: string): PlanMeta {
    const path = join(this.planDir(id), 'meta.yaml')
    if (!existsSync(path)) throw new Error(`Plan not found: ${id}`)
    const meta = yaml.load(readFileSync(path, 'utf8')) as PlanMeta
    if (!meta?.id) throw new Error(`Invalid meta.yaml for ${id}`)
    if (!meta.workflow_id?.trim()) {
      meta.workflow_id = 'ship-default'
    }
    return meta
  }

  writeMeta(meta: PlanMeta): void {
    mkdirSync(this.planDir(meta.id), { recursive: true })
    meta.updated_at = new Date().toISOString()
    writeFileSync(join(this.planDir(meta.id), 'meta.yaml'), yaml.dump(meta, { lineWidth: 120 }), 'utf8')
  }

  readExecution(id: string): ExecutionConfig {
    const path = join(this.planDir(id), 'execution.yaml')
    if (!existsSync(path)) throw new Error(`execution.yaml missing for ${id}`)
    const raw = yaml.load(readFileSync(path, 'utf8')) as Record<string, unknown>
    return normalizeExecution(raw)
  }

  readExecutionYaml(id: string): string {
    const path = join(this.planDir(id), 'execution.yaml')
    if (!existsSync(path)) throw new Error(`execution.yaml missing for ${id}`)
    return readFileSync(path, 'utf8')
  }

  writeExecution(id: string, execution: ExecutionConfig): void {
    const errors = validateWorkflow(execution.workflow)
    if (errors.length) throw new Error(`Invalid workflow: ${errors.join('; ')}`)
    mkdirSync(this.planDir(id), { recursive: true })
    writeFileSync(
      join(this.planDir(id), 'execution.yaml'),
      yaml.dump(execution, { lineWidth: 120 }),
      'utf8',
    )
  }

  writeExecutionYaml(id: string, rawYaml: string): ExecutionConfig {
    const parsed = yaml.load(rawYaml) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') throw new Error('execution.yaml must be a YAML object')
    const execution = normalizeExecution(parsed)
    this.writeExecution(id, execution)
    return execution
  }

  readSpec(id: string): PlanSpec {
    const dir = this.planDir(id)
    const read = (file: SpecFile) => {
      const path = join(dir, file)
      if (!existsSync(path)) throw new Error(`${file} missing for ${id}`)
      return readFileSync(path, 'utf8')
    }
    return {
      requirements: read('requirements.md'),
      design: read('design.md'),
      tasks: read('tasks.md'),
    }
  }

  writeSpecFile(id: string, file: SpecFile, content: string): void {
    mkdirSync(this.planDir(id), { recursive: true })
    writeFileSync(join(this.planDir(id), file), content, 'utf8')
    const meta = this.readMeta(id)
    this.writeMeta(meta)
  }

  readMessages(id: string): MessageEntry[] {
    const path = join(this.planDir(id), 'messages.jsonl')
    if (!existsSync(path)) return []
    return readFileSync(path, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line) as MessageEntry)
  }

  appendMessage(
    id: string,
    role: 'user' | 'system' | 'assistant',
    text: string,
    refs?: MessageRef[],
    subsessionId?: string,
    meta?: import('./types.js').AgentReplyMeta,
  ): MessageEntry {
    const entry: MessageEntry = {
      id: uuid(),
      at: new Date().toISOString(),
      role,
      text,
      ...(refs?.length ? { refs } : {}),
      ...(subsessionId ? { subsession_id: subsessionId } : {}),
      ...(meta && Object.keys(meta).length > 0 ? { meta } : {}),
    }
    mkdirSync(this.planDir(id), { recursive: true })
    appendFileSync(join(this.planDir(id), 'messages.jsonl'), `${JSON.stringify(entry)}\n`, 'utf8')
    return entry
  }

  getPlanDetail(id: string): PlanDetail {
    const meta = this.readMeta(id)
    const index = this.sessions.readIndex(id)
    return {
      id: meta.id,
      title: meta.title,
      intent: meta.intent,
      status: meta.status,
      lead_agent: meta.lead_agent,
      current_phase: meta.current_phase,
      updated_at: meta.updated_at,
      meta,
      spec: this.readSpec(id),
      execution: this.readExecution(id),
      messages: this.readMessages(id),
      sessions: this.sessions.listSessions(id),
      active_session_id: index.active_session_id,
    }
  }

  createSession(input: { agent: AgentKind; title?: string; workflow?: string }): PlanMeta {
    const title = input.title?.trim() || 'New session'
    const base = slugify(title) || 'session'
    let id = base
    let n = 1
    while (existsSync(this.planDir(id))) {
      id = `${base}-${n++}`
    }
    const now = new Date().toISOString()

    const workspaceFolder = this.getWorkspace()
    const catalog = listWorkflowTemplates(workspaceFolder)
    const workflowId = input.workflow?.trim() || catalog.default_id
    const execution = loadWorkflowTemplate(workflowId, workspaceFolder)

    mkdirSync(this.planDir(id), { recursive: true })
    writeFileSync(join(this.planDir(id), 'requirements.md'), '# Specification\n\n', 'utf8')
    writeFileSync(join(this.planDir(id), 'design.md'), '# Design\n\n', 'utf8')
    writeFileSync(join(this.planDir(id), 'tasks.md'), '# Tasks\n\n- [ ] \n', 'utf8')
    writeFileSync(join(this.planDir(id), 'execution.yaml'), yaml.dump(execution, { lineWidth: 120 }), 'utf8')

    const meta: PlanMeta = {
      id,
      title,
      intent: '',
      status: 'draft',
      lead_agent: input.agent,
      current_phase: execution.workflow.entry,
      workflow_id: workflowId,
      created_at: now,
      updated_at: now,
    }
    this.writeMeta(meta)
    return meta
  }

  syncTitleFromSpec(meta: PlanMeta): PlanMeta {
    const reqPath = join(this.planDir(meta.id), 'requirements.md')
    if (!existsSync(reqPath)) return meta
    const raw = readFileSync(reqPath, 'utf8')
    if (raw.includes('Pending spec phase')) return meta
    const match = raw.match(/^#\s+(.+)$/m)
    if (!match?.[1]?.trim()) return meta
    meta.title = match[1].trim()
    if (meta.status === 'draft' || meta.status === 'running') {
      meta.status = 'ready'
    }
    this.writeMeta(meta)
    return meta
  }

  getPhase(execution: ExecutionConfig, phaseId: string): ExecutionPhase {
    const node = getNode(execution.workflow, phaseId)
    if (isStepNode(node)) return stepNodeAsPhase(node)
    throw new Error(`Phase ${phaseId} is not a runnable step`)
  }

  agentForPhase(execution: ExecutionConfig, phaseId: string): AgentKind {
    return getAgentNode(execution.workflow, phaseId).agent
  }

  markPhaseRunning(meta: PlanMeta, execution: ExecutionConfig, phaseId: string): void {
    meta.status = 'running'
    meta.current_phase = phaseId
    execution.workflow = updateNodeStatus(execution.workflow, phaseId, 'running')
    const loop = execution.workflow.nodes.find(
      n => isLoopNode(n) && n.body.includes(phaseId),
    )
    if (loop && isLoopNode(loop) && loop.status === 'pending') {
      execution.workflow = updateNodeStatus(execution.workflow, loop.id, 'running')
    }
    this.writeMeta(meta)
    this.writeExecution(meta.id, execution)
  }

  tryCompletePhase(
    meta: PlanMeta,
    execution: ExecutionConfig,
    phaseId: string,
    exitCode: number | null,
  ): { meta: PlanMeta; execution: ExecutionConfig } {
    if (exitCode !== 0) {
      execution.workflow = updateNodeStatus(execution.workflow, phaseId, 'failed')
      meta.status = 'failed'
      this.writeMeta(meta)
      this.writeExecution(meta.id, execution)
      return { meta, execution }
    }

    execution.workflow = updateNodeStatus(execution.workflow, phaseId, 'done')
    const spec = this.readSpec(meta.id)
    let nextTarget = resolveNextAfterAgentComplete(execution.workflow, phaseId, spec.tasks)

    const loop = execution.workflow.nodes.find(
      n => isLoopNode(n) && n.body.includes(phaseId) && n.body[n.body.length - 1] === phaseId,
    )
    if (loop && isLoopNode(loop) && nextTarget === loop.body[0]) {
      execution.workflow = resetLoopBody(execution.workflow, loop.id)
    }

    if (nextTarget) {
      meta.current_phase = nextTarget
      meta.status = 'running'
    } else {
      if (loop && isLoopNode(loop)) {
        execution.workflow = updateNodeStatus(execution.workflow, loop.id, 'done')
      }
      const agentNodes = listStepNodes(execution.workflow)
      const allDone = agentNodes.every(n => n.status === 'done' || n.status === 'skipped')
      meta.status = allDone ? 'done' : 'running'
      meta.current_phase = phaseId
    }

    this.writeMeta(meta)
    this.writeExecution(meta.id, execution)
    return { meta, execution }
  }

  listSubsessionsForNode(planId: string, nodeId: string): import('./types.js').SubsessionDoc[] {
    const sessions = this.sessions.listSessions(planId)
    return sessions.flatMap(s => s.subsessions.filter(sub => sub.phase_id === nodeId))
  }

  buildNodePreview(
    planId: string,
    nodeId: string,
    workspaceFolder: string,
  ): import('./types.js').WorkflowNodePreview {
    const meta = this.readMeta(planId)
    const execution = this.readExecution(planId)
    const node = execution.workflow.nodes.find(n => n.id === nodeId)
    if (!node) throw new Error(`Unknown workflow node: ${nodeId}`)

    switch (node.type) {
      case 'loop':
        return {
          node_id: node.id,
          type: 'loop',
          title: node.title,
          prompt: [
            `# Loop: ${node.title}`,
            '',
            `max_iterations: ${node.max_iterations}`,
            `until: ${node.until}`,
            `body: ${node.body.join(' → ')}`,
            `iteration: ${node.iteration ?? 0}`,
            `status: ${node.status}`,
          ].join('\n'),
          refs: [],
          subsessions: this.listSubsessionsForNode(planId, nodeId),
        }

      case 'check':
        return {
          node_id: node.id,
          type: 'check',
          title: node.title,
          commands: node.commands,
          prompt: [
            `# Check: ${node.title}`,
            '',
            'Deterministic shift-left step (Stripe Minions-style). Commands run in workspace root:',
            '',
            ...node.commands.map(c => `- \`${c}\``),
          ].join('\n'),
          refs: [],
          subsessions: this.listSubsessionsForNode(planId, nodeId),
        }

      case 'agent': {
        const skillName = node.skill
        let skillMeta: { path: string; scope: import('./types.js').SkillRef['scope'] } | null = null
        if (skillName) {
          const skill = findSkillByName(node.agent, skillName, workspaceFolder, this.bundledSkillsRoot)
          if (skill) skillMeta = { path: skill.path, scope: skill.scope }
        }

        const prompt = this.buildPhasePrompt(meta, execution, node.id, workspaceFolder, false, node)
        const messages = this.readMessages(planId)
        const refs = collectRefsFromMessages(messages)

        return {
          node_id: node.id,
          type: 'agent',
          title: node.title,
          agent: node.agent,
          mode: node.mode,
          skill: node.skill,
          skill_path: skillMeta?.path,
          skill_scope: skillMeta?.scope,
          prompt_hint: node.prompt_hint,
          prompt,
          refs,
          subsessions: this.listSubsessionsForNode(planId, nodeId),
        }
      }

      default:
        return assertNever(node, 'Cannot preview node')
    }
  }

  setPlanStatus(id: string, status: PlanMeta['status']): PlanMeta {
    const meta = this.readMeta(id)
    meta.status = status
    this.writeMeta(meta)
    return meta
  }

  deletePlan(id: string): void {
    const dir = this.planDir(id)
    if (!existsSync(dir)) throw new Error(`Plan not found: ${id}`)
    rmSync(dir, { recursive: true, force: true })
  }

  buildPhasePrompt(
    meta: PlanMeta,
    execution: ExecutionConfig,
    phaseId: string,
    workspaceFolder: string,
    scrutiny = false,
    agentNode?: import('./types.js').WorkflowAgentNode,
  ): string {
    const phase = agentNode ? agentNodeAsPhase(agentNode) : this.getPhase(execution, phaseId)
    const spec = this.readSpec(meta.id)
    const messages = this.readMessages(meta.id)
    const refsBlock = formatRefsBlock(collectRefsFromMessages(messages))
    const recent = messages.slice(-12)
    const userMessages = recent
      .filter(m => m.role === 'user')
      .map(m => `- [${m.at}] ${m.text}`)
      .join('\n')

    const mode = modeForNode(phaseId, agentNode?.mode)
    const modeBlock = modeInstruction(mode)

    const languageGuidance = composeAgentGuidance({
      templatesRoot: this.templatesRoot,
      workspaceFolder,
      mode,
      designMd: spec.design,
    })

    let conductorBlock = ''
    const skillName =
      agentNode?.skill ?? (phase.id === 'spec' && !scrutiny ? 'autocode-plan' : undefined)
    if (skillName && !scrutiny) {
      const skillAgent = agentNode?.agent ?? meta.lead_agent
      const bundled = findSkillByName(skillAgent, skillName, this.getWorkspace(), this.bundledSkillsRoot)
      if (bundled) {
        conductorBlock = [`## Conductor skill: ${skillName}`, readSkillBody(bundled.path)].join('\n\n')
      }
    }
    if (agentNode?.prompt_hint) {
      conductorBlock = [conductorBlock, `## Node hint\n${agentNode.prompt_hint}`].filter(Boolean).join('\n\n')
    }

    if (scrutiny) {
      return [
        '# Autocode — scrutiny pass',
        '',
        `Working directory: ${workspaceFolder}`,
        `Plan folder: ${this.planDir(meta.id)}`,
        '',
        'Review the work against requirements.md acceptance criteria and design.md.',
        'Write findings to the message thread via updating tasks.md verification log if needed.',
        '',
        '## requirements.md',
        spec.requirements.slice(0, 6000),
        '',
        '## design.md',
        spec.design.slice(0, 4000),
        '',
        '## tasks.md',
        spec.tasks.slice(0, 6000),
      ].join('\n')
    }

    const parts = [
      '# Autocode — execute phase',
      '',
      `Working directory (cd here first): ${workspaceFolder}`,
      `Plan folder: ${this.planDir(meta.id)}`,
      `Plan: ${meta.title}`,
      `Intent: ${meta.intent}`,
      '',
      `## Phase: ${phase.title} (${phase.id})`,
      `Harness role: ${agentNode?.role ?? 'inferred from mode'}`,
      '',
      modeBlock,
      '',
      languageGuidance ?? '',
      '',
      conductorBlock,
      refsBlock,
      phase.id === 'spec' ? '' : '## requirements.md',
      phase.id === 'spec' ? '' : spec.requirements.slice(0, 6000),
      phase.id === 'spec' ? '' : '',
      phase.id === 'spec' ? '' : '## design.md',
      phase.id === 'spec' ? '' : spec.design.slice(0, 4000),
      phase.id === 'spec' ? '' : '',
      phase.id === 'spec' ? '' : '## tasks.md',
      phase.id === 'spec' ? '' : spec.tasks.slice(0, 6000),
      '',
      userMessages ? `## Operator messages\n${userMessages}` : '',
      '',
      '## Rules',
      '- One canonical path per behavior; fail loud on missing data.',
      '- Do not ask questions unless blocked — document choices in the spec files.',
      '- All code changes happen under the working directory.',
      '- Do not pass --model or pick models — use `autocode execute --role implement` etc.',
    ].filter(Boolean)
    appendMemoryBlock(parts, this.getMemoryExcerpt())
    return parts.join('\n')
  }

  buildChatPrompt(meta: PlanMeta, agent: AgentKind): string {
    const messages = this.readMessages(meta.id)
    const latest = latestUserMessage(messages)
    if (!latest) return ''

    const workspaceFolder = this.getWorkspace()
    const parts: string[] = []

    const skillBlock = formatAutocodePlannerSkill(agent, workspaceFolder, this.bundledSkillsRoot)
    if (skillBlock) parts.push(skillBlock)
    parts.push(
      formatAutocodeSessionHeader(
        workspaceFolder,
        this.planDir(meta.id),
        meta.title,
        meta.id,
      ),
    )

    parts.push(latest.text)
    if (latest.refs?.length) {
      parts.push(formatRefsBlock(latest.refs))
    }
    const memory = this.getMemoryExcerpt()
    if (memory) {
      parts.push(['## Workspace memory', memory].join('\n\n'))
    }
    return parts.join('\n\n')
  }
}

function latestUserMessage(messages: MessageEntry[]): MessageEntry | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i]!
    if (msg.role === 'user') return msg
  }
  return null
}
