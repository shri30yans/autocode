import type { AgentKind } from '../../types.js'

export interface LogLine {
  stream: 'stdout' | 'stderr'
  line: string
}

export interface CliSessionRecord {
  cli_session_id: string
  cli_agent: AgentKind
}

/** Per-agent CLI: session resume and spawn args. Output parsing lives in lib/output.ts. */
export interface AgentCli {
  readonly kind: AgentKind
  parseSessionId(lines: string[]): string | null
  supportsLatestResume(): boolean
  argsForResume(baseArgs: string[], cliSessionId: string | null): string[]
}
