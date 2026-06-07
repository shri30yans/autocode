import type { LogLine } from './types.js'

/** Resume the agent's most recent native conversation (--continue / --last). */
export const CLI_SESSION_LATEST = '__latest__'

export function isCliSessionLatest(id: string): boolean {
  return id === CLI_SESSION_LATEST
}

export function hasCliResume(cliSessionId: string | null | undefined): boolean {
  return typeof cliSessionId === 'string' && cliSessionId.length > 0
}

export function withoutResumeFlags(args: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!
    if (arg === '--continue' || arg === '--resume' || arg === '--session' || arg === '-c' || arg === '-s') {
      if (arg === '--resume' || arg === '--session' || arg === '-s') i += 1
      continue
    }
    out.push(arg)
  }
  return out
}

export type { LogLine }
