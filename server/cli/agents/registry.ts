import type { AgentConfig, AgentKind } from '../../types.js'
import type { AgentSpawnPlan } from '../types.js'
import {
  withModelArg,
} from '../../../lib/agent-model.js'
import { parseAgentOutput } from '../../../lib/output.js'
import { buildSpawnArgs } from '../prompt.js'
import { claudeCli } from './claude.js'
import { codexCli } from './codex.js'
import { cursorCli } from './cursor.js'
import { opencodeCli } from './opencode.js'
import { CLI_SESSION_LATEST } from './shared.js'
import type { AgentCli, CliSessionRecord, LogLine } from './types.js'

const AGENTS: Record<AgentKind, AgentCli> = {
  codex: codexCli,
  claude: claudeCli,
  cursor: cursorCli,
  opencode: opencodeCli,
}

export function getAgentCli(kind: AgentKind): AgentCli {
  const agent = AGENTS[kind]
  if (!agent) throw new Error(`No CLI adapter for agent: ${kind}`)
  return agent
}

export function listAgentClis(): AgentCli[] {
  return Object.values(AGENTS)
}

export function parseCliSessionId(agent: AgentKind, lines: string[]): string | null {
  return getAgentCli(agent).parseSessionId(lines)
}

export function agentSupportsLatestResume(agent: AgentKind): boolean {
  return getAgentCli(agent).supportsLatestResume()
}

export function agentArgsForResume(
  agent: AgentKind,
  baseArgs: string[],
  cliSessionId: string | null,
): string[] {
  return getAgentCli(agent).argsForResume(baseArgs, cliSessionId)
}

export { parseAgentOutput } from '../../../lib/output.js'

export function extractAgentReply(agent: AgentKind, logs: LogLine[]): string | null {
  return parseAgentOutput(logs, agent).reply
}

export function resolveStoredCliSession(
  agent: AgentKind,
  lines: string[],
  priorCliSessionId: string | null,
): CliSessionRecord | null {
  const adapter = getAgentCli(agent)
  const parsed = adapter.parseSessionId(lines)
  if (parsed) {
    return { cli_session_id: parsed, cli_agent: agent }
  }
  if (!priorCliSessionId && adapter.supportsLatestResume()) {
    return { cli_session_id: CLI_SESSION_LATEST, cli_agent: agent }
  }
  return null
}

export function buildAgentSpawnPlan(
  agent: AgentKind,
  agentCfg: AgentConfig,
  prompt: string,
  cliSessionId: string | null,
  model: string | null,
): AgentSpawnPlan {
  let args = getAgentCli(agent).argsForResume(agentCfg.args, cliSessionId)
  if (model) {
    args = withModelArg(agent, agentCfg, args, model)
  }
  const effectiveCfg: AgentConfig = { ...agentCfg, args }
  return buildSpawnArgs(effectiveCfg, prompt)
}

export { CLI_SESSION_LATEST } from './shared.js'
export { hasCliResume, isCliSessionLatest } from './shared.js'
