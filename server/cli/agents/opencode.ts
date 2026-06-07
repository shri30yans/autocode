import type { AgentCli } from './types.js'
import { hasCliResume, isCliSessionLatest, withoutResumeFlags } from './shared.js'
import { lastStdoutJsonField } from '../../../lib/output.js'

const SESSION_PREFIX = 'ses'

function isOpencodeSessionId(id: string): boolean {
  return id.startsWith(SESSION_PREFIX)
}

export const opencodeCli: AgentCli = {
  kind: 'opencode',

  parseSessionId(lines: string[]): string | null {
    const id = lastStdoutJsonField(lines, ['sessionID', 'sessionId', 'session_id'])
    if (!id || !isOpencodeSessionId(id)) return null
    return id
  },

  supportsLatestResume(): boolean {
    return true
  },

  argsForResume(baseArgs: string[], cliSessionId: string | null): string[] {
    if (!hasCliResume(cliSessionId)) return [...baseArgs]
    const extras = withoutResumeFlags(baseArgs).filter(a => a !== 'run')
    if (isCliSessionLatest(cliSessionId!)) return ['run', '--continue', ...extras]
    return ['run', '--session', cliSessionId!, ...extras]
  },
}
