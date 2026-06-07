export type AgentKind = 'codex' | 'claude' | 'cursor' | 'opencode'

export interface LogLine {
  stream: 'stdout' | 'stderr'
  line: string
}

export interface AgentReplyUsage {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
}

export interface AgentReplyMeta {
  session_id?: string
  model?: string
  provider?: string
  sandbox?: string
  approval?: string
  reasoning?: string
  duration_ms?: number
  cost_usd?: number
  num_turns?: number
  is_error?: boolean
  usage?: AgentReplyUsage
}

export interface ParsedAgentOutput {
  reply: string | null
  meta: AgentReplyMeta
}

export interface AgentModelCatalog {
  agent: AgentKind
  models: string[]
  default_model: string
  model_flag: string
}

export interface AgentModelFields {
  modelFlag?: string
  defaultModel: string
  models: string[]
}
