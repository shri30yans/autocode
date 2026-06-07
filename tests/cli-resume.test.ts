import { describe, expect, it } from 'vitest'
import {
  CLI_SESSION_LATEST,
  agentArgsForResume,
  buildAgentSpawnPlan,
  parseCliSessionId,
  resolveStoredCliSession,
} from '../server/cli/session.js'
import type { AgentConfig } from '../server/types.js'

describe('parseCliSessionId', () => {
  it('reads codex session id from stderr metadata', () => {
    expect(
      parseCliSessionId('codex', ['session id: 019ea2d4-63d3-74b2-b419-2e9b069973b2']),
    ).toBe('019ea2d4-63d3-74b2-b419-2e9b069973b2')
  })

  it('reads claude session id from json stdout', () => {
    const line = JSON.stringify({
      type: 'result',
      result: 'Hey!',
      session_id: '4f655553-264d-4dfa-9cb2-7def33144e8c',
    })
    expect(parseCliSessionId('claude', [line])).toBe('4f655553-264d-4dfa-9cb2-7def33144e8c')
  })

  it('reads cursor chat id from json stdout', () => {
    const line = JSON.stringify({ chatId: 'chat_abc123', result: 'done' })
    expect(parseCliSessionId('cursor', [line])).toBe('chat_abc123')
  })

  it('reads opencode session id from json stdout', () => {
    const line = JSON.stringify({ sessionID: 'ses_01HZZZZZZZZZZZZZZZZZZZZZZZ' })
    expect(parseCliSessionId('opencode', [line])).toBe('ses_01HZZZZZZZZZZZZZZZZZZZZZZZ')
  })

  it('ignores non-opencode session ids for opencode agent', () => {
    const line = JSON.stringify({ session_id: '4f655553-264d-4dfa-9cb2-7def33144e8c' })
    expect(parseCliSessionId('opencode', [line])).toBeNull()
  })
})

describe('agentArgsForResume', () => {
  it('starts fresh codex args without a cli session', () => {
    expect(agentArgsForResume('codex', ['exec', '--skip-git-repo-check'], null)).toEqual([
      'exec',
      '--skip-git-repo-check',
    ])
  })

  it('resumes codex with explicit session id', () => {
    expect(
      agentArgsForResume('codex', ['exec', '--skip-git-repo-check'], 'abc-123'),
    ).toEqual(['exec', 'resume', 'abc-123', '--skip-git-repo-check'])
  })

  it('resumes codex with --last when latest marker is stored', () => {
    expect(
      agentArgsForResume('codex', ['exec', '--skip-git-repo-check'], CLI_SESSION_LATEST),
    ).toEqual(['exec', 'resume', '--last', '--skip-git-repo-check'])
  })

  it('resumes claude with --resume when session id is known', () => {
    expect(
      agentArgsForResume('claude', ['-p', '--output-format', 'json'], 'sess-1'),
    ).toEqual(['-p', '--output-format', 'json', '--resume', 'sess-1'])
  })

  it('resumes claude with --continue for latest marker', () => {
    expect(
      agentArgsForResume('claude', ['-p', '--output-format', 'json'], CLI_SESSION_LATEST),
    ).toEqual(['-p', '--output-format', 'json', '--continue'])
  })

  it('resumes cursor with --resume chat id', () => {
    expect(
      agentArgsForResume(
        'cursor',
        ['-p', '--force', '--output-format', 'json'],
        'chat_abc',
      ),
    ).toEqual(['-p', '--force', '--output-format', 'json', '--resume', 'chat_abc'])
  })

  it('resumes opencode with --session', () => {
    expect(
      agentArgsForResume('opencode', ['run', '--format', 'json'], 'ses_abc'),
    ).toEqual(['run', '--session', 'ses_abc', '--format', 'json'])
  })

  it('resumes opencode with --continue for latest marker', () => {
    expect(
      agentArgsForResume('opencode', ['run', '--format', 'json'], CLI_SESSION_LATEST),
    ).toEqual(['run', '--continue', '--format', 'json'])
  })
})

describe('resolveStoredCliSession', () => {
  it('stores parsed id when present', () => {
    expect(
      resolveStoredCliSession('claude', [JSON.stringify({ session_id: 'abc' })], null),
    ).toEqual({ cli_session_id: 'abc', cli_agent: 'claude' })
  })

  it('falls back to latest marker after first successful turn without parsed id', () => {
    expect(resolveStoredCliSession('cursor', ['plain text reply'], null)).toEqual({
      cli_session_id: CLI_SESSION_LATEST,
      cli_agent: 'cursor',
    })
  })

  it('does not overwrite with latest marker when prior id exists but parse fails', () => {
    expect(resolveStoredCliSession('claude', ['plain text'], 'existing-id')).toBeNull()
  })
})

describe('buildAgentSpawnPlan', () => {
  it('routes resumed codex prompts to stdin', () => {
    const cfg: AgentConfig = {
      command: 'codex',
      args: ['exec', '--skip-git-repo-check'],
      promptViaStdin: true,
      defaultModel: '',
      models: [],
    }
    const plan = buildAgentSpawnPlan('codex', cfg, 'follow up', 'sess-1', null)
    expect(plan.args).toEqual(['exec', 'resume', 'sess-1', '--skip-git-repo-check'])
    expect(plan.stdinPrompt).toBe('follow up')
  })
})
