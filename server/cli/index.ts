import { createPlatformCli } from './platform/index.js'

const platform = createPlatformCli()

export function commandOnPath(command: string): boolean {
  return platform.commandOnPath(command)
}

export function resolveSpawnCommand(command: string) {
  return platform.resolveSpawnCommand(command)
}

export function killProcessTree(pid: number): void {
  platform.killProcessTree(pid)
}

export function activePlatformId() {
  return platform.id
}

export { buildSpawnArgs } from './prompt.js'
export { deliverStdin } from './stdin.js'
export {
  CLI_SESSION_LATEST,
  agentArgsForResume,
  agentSupportsLatestResume,
  buildAgentSpawnPlan,
  extractAgentReply,
  getAgentCli,
  hasCliResume,
  isCliSessionLatest,
  listAgentClis,
  parseCliSessionId,
  resolveStoredCliSession,
} from './session.js'
export type { AgentCli, CliSessionRecord, LogLine } from './session.js'
export type { AgentSpawnPlan, ResolvedSpawnCommand } from './types.js'
export { createPlatformCli } from './platform/index.js'
export type { PlatformCli, PlatformCliId } from './platform/index.js'
