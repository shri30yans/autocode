import { describe, expect, it } from 'vitest'
import { assertNever } from '../lib/exhaustive.js'

describe('assertNever', () => {
  it('throws with object type field when present', () => {
    expect(() => assertNever({ type: 'unknown' } as never, 'Cannot preview node')).toThrow(
      'Cannot preview node: unknown',
    )
  })
})
