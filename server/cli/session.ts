/** Facade over per-agent CLI adapters. Implementation lives in ./agents/. */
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
  parseAgentOutput,
  parseCliSessionId,
  resolveStoredCliSession,
} from './agents/index.js'

export type { AgentCli, CliSessionRecord, LogLine } from './agents/index.js'
