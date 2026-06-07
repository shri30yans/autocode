import { describe, expect, it } from 'vitest'
import { parseAgentOutput } from '../lib/output.js'
import { extractAgentReply } from '../server/cli/agents/registry.js'
import { claudeCli } from '../server/cli/agents/claude.js'

describe('parseAgentOutput', () => {
  it('extracts claude json result field', () => {
    const reply = extractAgentReply('claude', [
      {
        stream: 'stdout',
        line: JSON.stringify({
          type: 'result',
          result: 'Hello from Claude',
          session_id: 'abc',
        }),
      },
    ])
    expect(reply).toBe('Hello from Claude')
  })

  it('prefers codex stdout over stderr noise', () => {
    const reply = parseAgentOutput(
      [
        { stream: 'stderr', line: 'Reading prompt from stdin...' },
        { stream: 'stdout', line: 'Hello from agent' },
      ],
      'codex',
    ).reply
    expect(reply).toBe('Hello from agent')
  })

  it('uses codex stderr content when stdout is empty', () => {
    const reply = parseAgentOutput(
      [
        { stream: 'stderr', line: 'Warning: no stdin data received in 3s' },
        { stream: 'stderr', line: 'session id: abc-123' },
        { stream: 'stderr', line: 'Actual reply on stderr' },
      ],
      'codex',
    ).reply
    expect(reply).toBe('Actual reply on stderr')
  })
})

describe('claudeCli', () => {
  it('parses session id from json output', () => {
    const id = claudeCli.parseSessionId([
      JSON.stringify({ type: 'result', session_id: '4f655553-264d-4dfa-9cb2-7def33144e8c' }),
    ])
    expect(id).toBe('4f655553-264d-4dfa-9cb2-7def33144e8c')
  })
})
