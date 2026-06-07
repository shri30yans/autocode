export type { AgentKind, AgentReplyMeta, AgentReplyUsage, AgentModelCatalog } from '@lib/types'
import type { AgentKind, AgentReplyMeta } from '@lib/types'
export type EditorKind = 'vscode' | 'cursor' | 'intellij' | 'opencode'

export type SpecTab = 'requirements.md' | 'design.md' | 'tasks.md'

export interface Subsession {
  id: string
  session_id: string
  agent: AgentKind
  kind: 'orchestrator' | 'subagent'
  phase_id: string
  phase_title: string
  status: string
  work: string
  started_at: string
  finished_at?: string
}

export interface Session {
  id: string
  status: string
  lead_agent: AgentKind
  started_at: string
  current_work: string
  subsessions: Subsession[]
}

export interface PlanView {
  id: string
  title: string
  intent: string
  status: string
  lead_agent: AgentKind
  current_phase: string
  active_session_id: string | null
  sessions: Session[]
}

export interface Orchestrator {
  state: string
  lead_agent: AgentKind | null
  active_plans: number
  running_agents: number
  queued_agents: number
  current_work: string[]
}

export interface AgentJob {
  id: string
  planId: string
  sessionId: string
  subsessionId: string
  phaseId: string
  agent: AgentKind
  status: string
  chat?: boolean
}

export interface AgentView {
  orchestrator: Orchestrator
  plans: PlanView[]
  jobs?: { active: AgentJob[]; queued: AgentJob[] }
  workspace?: { activeFolder: string | null; recentFolders: string[] }
}

export interface WorkflowAgentNode {
  id: string
  type: 'agent'
  title: string
  agent: AgentKind
  role?: string
  mode?: string
  skill?: string
  prompt_hint?: string
  status: string
}

export interface WorkflowCheckNode {
  id: string
  type: 'check'
  title: string
  commands: string[]
  status: string
}

export interface WorkflowLoopNode {
  id: string
  type: 'loop'
  title: string
  max_iterations: number
  until: 'tasks_complete' | 'verify_pass'
  body: string[]
  status: string
  iteration?: number
}

export type WorkflowNode = WorkflowAgentNode | WorkflowLoopNode | WorkflowCheckNode

export interface WorkflowEdge {
  from: string
  to: string
  when?: 'always' | 'tasks_incomplete' | 'verify_failed'
}

export interface WorkflowGraph {
  entry: string
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
}

export interface ExecutionConfig {
  auto_advance: boolean
  stuck_policy: 'pause' | 'switch_agent' | 'scrutiny' | 'abort'
  scrutiny: { agent: AgentKind; trigger: 'after_phase' | 'on_failure' }
  workflow: WorkflowGraph
}

export interface WorkflowNodePreview {
  node_id: string
  type: 'agent' | 'loop' | 'check'
  title: string
  agent?: AgentKind
  mode?: string
  commands?: string[]
  skill?: string
  skill_path?: string
  skill_scope?: string
  prompt_hint?: string
  prompt: string
  refs: MessageRef[]
  subsessions: {
    id: string
    agent: AgentKind
    phase_title: string
    status: string
    work: string
  }[]
}

export interface MessageRef {
  kind: 'file' | 'skill'
  path?: string
  name?: string
  scope?: string
}

export interface MessageEntry {
  id: string
  at: string
  role: 'user' | 'system' | 'assistant'
  text: string
  refs?: MessageRef[]
  subsession_id?: string
  meta?: AgentReplyMeta
}

export interface PlanDetail {
  id: string
  title: string
  intent: string
  status: string
  lead_agent: AgentKind
  current_phase: string
  updated_at?: string
  spec: { requirements: string; design: string; tasks: string }
  execution: ExecutionConfig
  messages: MessageEntry[]
  sessions: Session[]
  active_session_id: string | null
}

export interface WorkspaceState {
  activeFolder: string | null
  recentFolders: string[]
  repoRoot: string
}

export interface AgentProbe {
  kind: AgentKind
  installed: boolean
  command: string
  version?: string
  error?: string
}

export interface SkillSummary {
  name: string
  description: string
  scope: 'global' | 'project' | 'bundled'
  agent: AgentKind
  path: string
  explicit_only: boolean
}

export interface SkillsPayload {
  agent: AgentKind
  global: SkillSummary[]
  project: SkillSummary[]
  bundled: SkillSummary[]
}

export interface AgentPromptFile {
  agent: AgentKind
  filename: string
  absolute_path: string
  exists: boolean
}
