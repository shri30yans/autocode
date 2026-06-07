/** Compile-time exhaustiveness for discriminated unions; runtime fail loud. */
export function assertNever(value: never, context: string): never {
  const label = discriminantLabel(value)
  throw new Error(`${context}: ${label}`)
}

function discriminantLabel(value: never): string {
  if (value !== null && typeof value === 'object' && 'type' in value) {
    const t = (value as { type: unknown }).type
    if (typeof t === 'string') return t
  }
  return typeof value
}
