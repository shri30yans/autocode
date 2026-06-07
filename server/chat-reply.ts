import type { AgentKind } from './types.js'
import { extractAgentReply, parseAgentOutput } from '../lib/agent-output.js'
import type { LogLine } from './cli/agents/types.js'

export { parseAgentOutput, extractAgentReply }
export type { ParsedAgentOutput, AgentReplyMeta, AgentReplyUsage } from '../lib/agent-output.js'

export function extractAssistantReply(
  logs: { stream: string; line: string }[],
  agent?: AgentKind,
): string {
  const kind = agent ?? 'codex'
  return extractAgentReply(logs as LogLine[], kind)
}
