import type { AgentKind } from './agent-kind.js'

export type { AgentKind }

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
  reply: string
  meta: AgentReplyMeta
}

const CODEX_STDERR_NOISE = [
  /no stdin data received/i,
  /^Reading prompt from stdin/i,
  /^OpenAI Codex v/i,
  /^-{2,}$/,
  /^workdir:/i,
  /^session id:/i,
]

const CLAUDE_STDERR_NOISE = [/no stdin data received/i]

function stripAnsi(line: string): string {
  return line.replace(/\u001b\[[0-9;]*m/g, '').trim()
}

function tryParseJsonLine(line: string): Record<string, unknown> | null {
  const trimmed = line.trim()
  if (!trimmed.startsWith('{')) return null
  try {
    return JSON.parse(trimmed) as Record<string, unknown>
  } catch {
    return null
  }
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = obj[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return undefined
}

function pickNumber(obj: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = obj[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return undefined
}

function parseJsonResultField(line: string): string | null {
  const json = tryParseJsonLine(line)
  if (!json) return null
  if (json.type === 'result' && typeof json.result === 'string') return json.result
  const text = pickString(json, ['result', 'text', 'content'])
  return text ?? null
}

function metaFromJson(json: Record<string, unknown>): AgentReplyMeta {
  const usageRaw = json.usage
  let usage: AgentReplyUsage | undefined
  if (usageRaw && typeof usageRaw === 'object') {
    const u = usageRaw as Record<string, unknown>
    usage = {
      input_tokens: pickNumber(u, ['input_tokens', 'inputTokens']),
      output_tokens: pickNumber(u, ['output_tokens', 'outputTokens']),
      cache_read_input_tokens: pickNumber(u, ['cache_read_input_tokens', 'cacheReadInputTokens']),
      cache_creation_input_tokens: pickNumber(u, [
        'cache_creation_input_tokens',
        'cacheCreationInputTokens',
      ]),
    }
  }

  return {
    session_id: pickString(json, ['session_id', 'sessionId', 'sessionID', 'chatId', 'chat_id']),
    model: pickString(json, ['model']),
    duration_ms: pickNumber(json, ['duration_ms', 'durationMs', 'duration_api_ms', 'durationApiMs']),
    cost_usd: pickNumber(json, ['total_cost_usd', 'totalCostUsd', 'cost_usd', 'costUsd']),
    num_turns: pickNumber(json, ['num_turns', 'numTurns']),
    is_error:
      json.is_error === true ||
      json.isError === true ||
      (json.type === 'result' && json.subtype === 'error'),
    usage,
  }
}

function metaFromStderrLine(line: string): Partial<AgentReplyMeta> {
  const trimmed = stripAnsi(line)
  const kv = trimmed.match(/^([a-z][a-z0-9 _-]+):\s*(.+)$/i)
  if (!kv) return {}
  const key = kv[1]!.toLowerCase().replace(/\s+/g, '_')
  const value = kv[2]!.trim()
  if (key === 'model') return { model: value }
  if (key === 'provider') return { provider: value }
  if (key === 'sandbox') return { sandbox: value }
  if (key === 'approval') return { approval: value }
  if (key.startsWith('reasoning')) return { reasoning: value }
  if (key === 'session_id') return { session_id: value }
  return {}
}

function isStderrNoise(line: string, patterns: RegExp[]): boolean {
  const trimmed = stripAnsi(line)
  if (!trimmed) return true
  return patterns.some(re => re.test(trimmed))
}

function stderrNoiseFor(agent: AgentKind): RegExp[] {
  if (agent === 'codex') return CODEX_STDERR_NOISE
  if (agent === 'claude') return CLAUDE_STDERR_NOISE
  return []
}

function mergeMeta(base: AgentReplyMeta, patch: Partial<AgentReplyMeta>): AgentReplyMeta {
  return {
    ...base,
    ...patch,
    usage: patch.usage ?? base.usage,
  }
}

function fallbackReply(logs: LogLine[], noise: RegExp[]): string {
  const stdout = logs
    .filter(l => l.stream === 'stdout')
    .map(l => l.line)
    .join('\n')
    .trim()
  if (stdout) return stdout

  return logs
    .filter(l => l.stream === 'stderr')
    .map(l => l.line)
    .filter(line => !isStderrNoise(line, noise))
    .join('\n')
    .trim()
}

export function parseAgentOutput(logs: LogLine[], agent: AgentKind): ParsedAgentOutput {
  let meta: AgentReplyMeta = {}
  let reply: string | null = null

  for (const log of logs) {
    if (log.stream === 'stderr') {
      meta = mergeMeta(meta, metaFromStderrLine(log.line))
      continue
    }
    const json = tryParseJsonLine(log.line)
    if (json) {
      meta = mergeMeta(meta, metaFromJson(json))
      const parsed = parseJsonResultField(log.line)
      if (parsed) reply = parsed
    }
  }

  if (!reply) {
    reply = fallbackReply(logs, stderrNoiseFor(agent))
  }

  return { reply, meta }
}

export function extractAgentReply(logs: LogLine[], agent: AgentKind): string {
  return parseAgentOutput(logs, agent).reply
}
