import type { AgentCli } from './types.js'
import { CLI_SESSION_LATEST, hasCliResume, isCliSessionLatest } from './shared.js'

const SESSION_RE = /session id:\s*([0-9a-f-]+)/i

export const codexCli: AgentCli = {
  kind: 'codex',

  parseSessionId(lines: string[]): string | null {
    for (const line of lines) {
      const match = line.match(SESSION_RE)
      if (match?.[1]) return match[1]
    }
    return null
  },

  supportsLatestResume(): boolean {
    return true
  },

  argsForResume(baseArgs: string[], cliSessionId: string | null): string[] {
    if (!hasCliResume(cliSessionId)) return [...baseArgs]
    const skip = baseArgs.includes('--skip-git-repo-check') ? ['--skip-git-repo-check'] : []
    if (isCliSessionLatest(cliSessionId!)) return ['exec', 'resume', '--last', ...skip]
    return ['exec', 'resume', cliSessionId!, ...skip]
  },
}

export { CLI_SESSION_LATEST }
