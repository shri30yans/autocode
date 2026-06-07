import { describe, expect, it } from 'vitest'
import { parseComposePrompt, derivePlanTitle } from '../server/compose.js'

describe('parseComposePrompt', () => {
  it('extracts file and skill tokens', () => {
    const parsed = parseComposePrompt('Fix auth @platform/internal/auth.go /design-directive')
    expect(parsed.filePaths).toEqual(['platform/internal/auth.go'])
    expect(parsed.skillNames).toEqual(['design-directive'])
    expect(parsed.text).toContain('Fix auth')
  })
})

describe('derivePlanTitle', () => {
  it('strips mentions for title', () => {
    expect(derivePlanTitle('Ship feature @foo/bar /skill')).toBe('Ship feature')
  })
})
