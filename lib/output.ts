import type { AgentKind, AgentReplyMeta, LogLine, ParsedAgentOutput } from './types.js'

export const CODEX_STDERR_NOISE = [
  /no stdin data received/i,
  /^Reading prompt from stdin/i,
  /^OpenAI Codex v/i,
  /^-{2,}$/,
  /^workdir:/i,
  /^model:/i,
  /^provider:/i,
  /^approval:/i,
  /^sandbox:/i,
  /^reasoning /i,
  /^session id:/i,
] as const

export function stripAnsi(line: string): string {
  return line.replace(/\u001b\[[0-9;]*m/g, '').trim()
}

export function tryParseJsonLine(line: string): Record<string, unknown> | null {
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

export function parseJsonResultField(line: string): string | null {
  const json = tryParseJsonLine(line)
  if (!json) return null
  if (json.type === 'result' && typeof json.result === 'string') return json.result
  return pickString(json, ['result', 'text', 'content']) ?? null
}

export function lastStdoutJsonField(lines: string[], keys: string[]): string | null {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const json = tryParseJsonLine(lines[i]!)
    if (!json) continue
    const value = pickString(json, keys)
    if (value) return value
  }
  return null
}

export function metaFromJson(json: Record<string, unknown>): AgentReplyMeta {
  const usageRaw = json.usage
  let usage: AgentReplyMeta['usage']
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

export function metaFromStderrLine(line: string): Partial<AgentReplyMeta> {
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

export function isStderrNoise(line: string, patterns: readonly RegExp[]): boolean {
  const trimmed = stripAnsi(line)
  if (!trimmed) return true
  return patterns.some(re => re.test(trimmed))
}

function mergeMeta(base: AgentReplyMeta, patch: Partial<AgentReplyMeta>): AgentReplyMeta {
  return {
    ...base,
    ...patch,
    usage: patch.usage ?? base.usage,
  }
}

function parseJsonAgentOutput(logs: LogLine[]): ParsedAgentOutput {
  let meta: AgentReplyMeta = {}
  let reply: string | null = null

  for (const log of logs) {
    if (log.stream === 'stderr') {
      meta = mergeMeta(meta, metaFromStderrLine(log.line))
      continue
    }
    const json = tryParseJsonLine(log.line)
    if (!json) continue
    meta = mergeMeta(meta, metaFromJson(json))
    const text = parseJsonResultField(log.line)
    if (text) reply = text
  }

  return { reply, meta }
}

function parseCodexOutput(logs: LogLine[]): ParsedAgentOutput {
  let meta: AgentReplyMeta = {}
  const stdoutLines: string[] = []
  const stderrReplyLines: string[] = []

  for (const log of logs) {
    if (log.stream === 'stderr') {
      meta = mergeMeta(meta, metaFromStderrLine(log.line))
      if (!isStderrNoise(log.line, CODEX_STDERR_NOISE)) {
        stderrReplyLines.push(stripAnsi(log.line))
      }
      continue
    }
    if (log.line.trim()) stdoutLines.push(log.line)
  }

  const stdout = stdoutLines.join('\n').trim()
  const stderrReply = stderrReplyLines.join('\n').trim()
  const reply = stdout || stderrReply || null
  return { reply, meta }
}

const OUTPUT_PARSERS: Record<AgentKind, (logs: LogLine[]) => ParsedAgentOutput> = {
  claude: parseJsonAgentOutput,
  cursor: parseJsonAgentOutput,
  opencode: parseJsonAgentOutput,
  codex: parseCodexOutput,
}

export function parseAgentOutput(logs: LogLine[], agent: AgentKind): ParsedAgentOutput {
  return OUTPUT_PARSERS[agent](logs)
}
