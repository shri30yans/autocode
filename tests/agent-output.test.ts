import { describe, expect, it } from 'vitest'
import { parseAgentOutput } from '../lib/output.js'
import { withModelArg, normalizeAgentModelFields } from '../lib/agent-model.js'

describe('parseAgentOutput', () => {
  it('extracts claude json result and metadata', () => {
    const parsed = parseAgentOutput(
      [
        {
          stream: 'stdout',
          line: JSON.stringify({
            type: 'result',
            result: 'Hello from Claude',
            session_id: 'abc-123',
            model: 'claude-sonnet-4-20250514',
            duration_ms: 1500,
            total_cost_usd: 0.0123,
            usage: { input_tokens: 100, output_tokens: 50 },
          }),
        },
      ],
      'claude',
    )
    expect(parsed.reply).toBe('Hello from Claude')
    expect(parsed.meta.session_id).toBe('abc-123')
    expect(parsed.meta.model).toBe('claude-sonnet-4-20250514')
    expect(parsed.meta.duration_ms).toBe(1500)
    expect(parsed.meta.cost_usd).toBe(0.0123)
    expect(parsed.meta.usage?.input_tokens).toBe(100)
  })

  it('extracts codex stderr metadata and stdout reply', () => {
    const parsed = parseAgentOutput(
      [
        { stream: 'stderr', line: 'model: o3' },
        { stream: 'stderr', line: 'provider: openai' },
        { stream: 'stderr', line: 'Reading prompt from stdin...' },
        { stream: 'stdout', line: 'Done.' },
      ],
      'codex',
    )
    expect(parsed.reply).toBe('Done.')
    expect(parsed.meta.model).toBe('o3')
    expect(parsed.meta.provider).toBe('openai')
  })

  it('returns null reply for incomplete json agent output', () => {
    const parsed = parseAgentOutput([{ stream: 'stdout', line: '{"type":"progress"}' }], 'claude')
    expect(parsed.reply).toBeNull()
  })
})

describe('withModelArg', () => {
  const claudeFields = normalizeAgentModelFields({
    defaultModel: 'sonnet',
    models: ['sonnet', 'opus'],
  })

  it('appends --model for claude', () => {
    expect(withModelArg('claude', claudeFields, ['-p', '--continue'], 'sonnet')).toEqual([
      '-p',
      '--continue',
      '--model',
      'sonnet',
    ])
  })

  it('appends -m for codex', () => {
    const codexFields = normalizeAgentModelFields({
      defaultModel: 'o3',
      models: ['o3'],
    })
    expect(withModelArg('codex', codexFields, ['exec', 'resume', '--last'], 'o3')).toEqual([
      'exec',
      'resume',
      '--last',
      '-m',
      'o3',
    ])
  })
})
