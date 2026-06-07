import type { AgentReplyMeta } from '../lib/types.js'

export type AgentKind = 'codex' | 'claude' | 'cursor' | 'opencode'

export type { AgentReplyMeta, AgentReplyUsage } from '../lib/types.js'

export interface WorkspaceState {
  activeFolder: string | null
  recentFolders: string[]
}

export type PlanStatus = 'draft' | 'ready' | 'running' | 'paused' | 'done' | 'failed'
export type PhaseStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped'
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'killed' | 'timeout'
export type StuckPolicy = 'pause' | 'switch_agent' | 'scrutiny' | 'abort'

export interface PlanMeta {
  id: string
  title: string
  intent: string
  status: PlanStatus
  lead_agent: AgentKind
  current_phase: string
  /** Prebuilt workflow id from templates/workflows/catalog.yaml */
  workflow_id: string
  created_at: string
  updated_at: string
}

export interface ExecutionPhase {
  id: string
  title: string
  agent: AgentKind
  status: PhaseStatus
}

export type WorkflowEdgeWhen = 'always' | 'tasks_incomplete' | 'verify_failed'

export interface WorkflowAgentNode {
  id: string
  type: 'agent'
  title: string
  agent: AgentKind
  /** Harness role — agent+model from workspace harness.json */
  role?: import('../lib/harness.js').HarnessRole
  /** Semantic task — prompt contract (implement_clean, adversarial_qa, …) */
  mode?: import('../lib/workflow-modes.js').WorkflowMode
  skill?: string
  prompt_hint?: string
  status: PhaseStatus
}

export interface WorkflowCheckNode {
  id: string
  type: 'check'
  title: string
  /** Shell commands run in workspace root (shift-left / deterministic nodes) */
  commands: string[]
  status: PhaseStatus
}

export type WorkflowUntil = 'tasks_complete' | 'verify_pass'

export interface WorkflowLoopNode {
  id: string
  type: 'loop'
  title: string
  max_iterations: number
  until: WorkflowUntil
  /** Agent and check node ids executed in order each iteration */
  body: string[]
  status: PhaseStatus
  iteration?: number
}

export type WorkflowNode = WorkflowAgentNode | WorkflowLoopNode | WorkflowCheckNode

export interface WorkflowEdge {
  from: string
  to: string
  when?: WorkflowEdgeWhen
}

export interface WorkflowGraph {
  entry: string
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
}

export interface ScrutinyConfig {
  agent: AgentKind
  trigger: 'after_phase' | 'on_failure'
}

export interface ExecutionConfig {
  auto_advance: boolean
  stuck_policy: StuckPolicy
  scrutiny: ScrutinyConfig
  workflow: WorkflowGraph
}

export interface PlanSpec {
  requirements: string
  design: string
  tasks: string
}

export type EditorKind = 'vscode' | 'cursor' | 'intellij' | 'opencode'

export interface MessageEntry {
  id: string
  at: string
  role: 'user' | 'system' | 'assistant'
  text: string
  refs?: MessageRef[]
  subsession_id?: string
  meta?: AgentReplyMeta
}

export interface FileRef {
  kind: 'file'
  path: string
  absolute_path: string
}

export interface SkillRef {
  kind: 'skill'
  name: string
  scope: 'global' | 'project' | 'bundled'
  path: string
}

export type MessageRef = FileRef | SkillRef

export interface AgentConfig {
  command: string
  args: string[]
  promptFlag?: string | null
  promptViaStdin?: boolean
  promptAsArg?: boolean
  probeArgs?: string[]
  extraEnv?: Record<string, string>
  modelFlag?: string
  defaultModel: string
  models: string[]
}

export interface AutocodeConfig {
  port: number
  repoRoot: string
  agents: Record<AgentKind, AgentConfig>
  concurrency: number
  maxRuntimeMinutes: number
}

export interface AgentJob {
  id: string
  planId: string
  sessionId: string
  subsessionId: string
  phaseId: string
  agent: AgentKind
  status: JobStatus
  enqueuedAt: string
  startedAt?: string
  finishedAt?: string
  exitCode?: number | null
  error?: string
  pid?: number
  scrutiny?: boolean
  chat?: boolean
  model?: string
  harness_role?: import('../lib/harness.js').HarnessRole
  check?: boolean
}

export interface AgentProbeResult {
  kind: AgentKind
  installed: boolean
  command: string
  version?: string
  error?: string
}

export interface PlanSummary {
  id: string
  title: string
  intent: string
  status: PlanStatus
  lead_agent: AgentKind
  current_phase: string
  updated_at: string
}

export interface PlanDetail extends PlanSummary {
  meta: PlanMeta
  spec: PlanSpec
  execution: ExecutionConfig
  messages: MessageEntry[]
  sessions: SessionSummary[]
  active_session_id: string | null
}

export type RunStatus = 'idle' | 'running' | 'done' | 'failed'

export interface SessionDoc {
  id: string
  project_id: string
  status: RunStatus
  lead_agent: AgentKind
  intent: string
  started_at: string
  finished_at?: string
  current_work: string
  active_subsession_id: string | null
  /** Native CLI session id (e.g. Codex resume id) for follow-up turns */
  cli_session_id?: string | null
  cli_agent?: AgentKind | null
}

export interface SubsessionDoc {
  id: string
  session_id: string
  project_id: string
  job_id: string
  agent: AgentKind
  kind: 'orchestrator' | 'subagent'
  phase_id: string
  phase_title: string
  status: JobStatus
  work: string
  started_at: string
  finished_at?: string
  exit_code?: number | null
  error?: string
  log_line_count: number
}

export interface WorkflowNodePreview {
  node_id: string
  type: WorkflowNode['type']
  title: string
  agent?: AgentKind
  mode?: WorkflowAgentNode['mode']
  commands?: string[]
  skill?: string
  skill_path?: string
  skill_scope?: SkillRef['scope']
  prompt_hint?: string
  prompt: string
  refs: MessageRef[]
  subsessions: SubsessionDoc[]
}

export interface SessionSummary {
  id: string
  status: RunStatus
  lead_agent: AgentKind
  started_at: string
  finished_at?: string
  current_work: string
  subsessions: SubsessionDoc[]
}

export interface OrchestratorStatus {
  state: RunStatus
  lead_agent: AgentKind | null
  active_plans: number
  running_agents: number
  queued_agents: number
  current_work: string[]
}

export interface AgentGuide {
  claude: { label: string; best_for: string[]; avoid: string[] }
  cursor: { label: string; best_for: string[]; avoid: string[] }
  codex: { label: string; best_for: string[]; avoid: string[] }
  opencode: { label: string; best_for: string[]; avoid: string[] }
  workspace: WorkspaceState
}

export interface PlanAgentView {
  id: string
  title: string
  intent: string
  status: PlanStatus
  lead_agent: AgentKind
  current_phase: string
  active_session_id: string | null
  sessions: SessionSummary[]
}

export interface AgentViewPayload {
  orchestrator: OrchestratorStatus
  plans: PlanAgentView[]
  jobs: { active: AgentJob[]; queued: AgentJob[] }
  workspace: { activeFolder: string | null; recentFolders: string[] }
}

export type LogEvent =
  | { type: 'job_log'; jobId: string; subsessionId?: string; stream: 'stdout' | 'stderr'; line: string }
  | { type: 'job_status'; job: AgentJob }
  | { type: 'plan_updated'; planId: string }
  | { type: 'agent_view'; view: AgentViewPayload }
  | { type: 'kill_switch'; active: boolean }

export const SPEC_FILES = ['requirements.md', 'design.md', 'tasks.md'] as const
export type SpecFile = (typeof SPEC_FILES)[number]
