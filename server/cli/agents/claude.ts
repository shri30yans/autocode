import type { AgentCli } from './types.js'
import { hasCliResume, isCliSessionLatest, withoutResumeFlags } from './shared.js'
import { lastStdoutJsonField } from '../../../lib/output.js'

export const claudeCli: AgentCli = {
  kind: 'claude',

  parseSessionId(lines: string[]): string | null {
    return lastStdoutJsonField(lines, ['session_id', 'sessionId'])
  },

  supportsLatestResume(): boolean {
    return true
  },

  argsForResume(baseArgs: string[], cliSessionId: string | null): string[] {
    if (!hasCliResume(cliSessionId)) return [...baseArgs]
    const args = withoutResumeFlags(baseArgs)
    if (isCliSessionLatest(cliSessionId!)) return [...args, '--continue']
    return [...args, '--resume', cliSessionId!]
  },
}
