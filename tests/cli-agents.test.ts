import { describe, expect, it } from 'vitest'
import { claudeCli } from '../server/cli/agents/claude.js'
import { codexCli } from '../server/cli/agents/codex.js'
import { cursorCli } from '../server/cli/agents/cursor.js'
import { opencodeCli } from '../server/cli/agents/opencode.js'
import { getAgentCli, listAgentClis } from '../server/cli/agents/registry.js'
import { CLI_SESSION_LATEST } from '../server/cli/agents/shared.js'

describe('agent registry', () => {
  it('registers all four agents', () => {
    expect(listAgentClis().map(a => a.kind).sort()).toEqual(['claude', 'codex', 'cursor', 'opencode'])
    expect(getAgentCli('codex')).toBe(codexCli)
  })
})

describe('codexCli', () => {
  it('resumes with explicit id or --last', () => {
    expect(codexCli.argsForResume(['exec', '--skip-git-repo-check'], 'abc')).toEqual([
      'exec',
      'resume',
      'abc',
      '--skip-git-repo-check',
    ])
    expect(codexCli.argsForResume(['exec', '--skip-git-repo-check'], CLI_SESSION_LATEST)).toEqual([
      'exec',
      'resume',
      '--last',
      '--skip-git-repo-check',
    ])
  })
})

describe('claudeCli', () => {
  it('resumes with --resume or --continue', () => {
    expect(claudeCli.argsForResume(['-p', '--output-format', 'json'], 'sess-1')).toEqual([
      '-p',
      '--output-format',
      'json',
      '--resume',
      'sess-1',
    ])
    expect(claudeCli.argsForResume(['-p', '--output-format', 'json'], CLI_SESSION_LATEST)).toEqual([
      '-p',
      '--output-format',
      'json',
      '--continue',
    ])
  })
})

describe('cursorCli', () => {
  it('parses chat id and resumes', () => {
    expect(
      cursorCli.parseSessionId([JSON.stringify({ chatId: 'chat_abc123', result: 'ok' })]),
    ).toBe('chat_abc123')
    expect(
      cursorCli.argsForResume(['-p', '--force', '--output-format', 'json'], 'chat_abc'),
    ).toEqual(['-p', '--force', '--output-format', 'json', '--resume', 'chat_abc'])
  })
})

describe('opencodeCli', () => {
  it('parses ses_* id and resumes with --session', () => {
    expect(
      opencodeCli.parseSessionId([JSON.stringify({ sessionID: 'ses_01HZZZZZZZZZZZZZZZZZZZZZZZ' })]),
    ).toBe('ses_01HZZZZZZZZZZZZZZZZZZZZZZZ')
    expect(opencodeCli.argsForResume(['run', '--format', 'json'], 'ses_abc')).toEqual([
      'run',
      '--session',
      'ses_abc',
      '--format',
      'json',
    ])
  })
})
