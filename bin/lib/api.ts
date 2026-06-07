export const DEFAULT_API = process.env.AUTOCODE_API ?? 'http://127.0.0.1:9480'

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function apiFetch(base: string, path: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(`${base.replace(/\/$/, '')}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new ApiError(res.status, (body as { error?: string }).error ?? res.statusText)
  }
  return body
}

export async function probeHealth(base: string): Promise<boolean> {
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/api/health`, {
      signal: AbortSignal.timeout(2000),
    })
    return res.ok
  } catch {
    return false
  }
}

export function parseGlobalFlags(argv: string[]): { api: string; rest: string[] } {
  const rest = [...argv]
  let api = DEFAULT_API
  while (rest[0]?.startsWith('--api')) {
    if (rest[0] === '--api' && rest[1]) {
      api = rest[1]
      rest.splice(0, 2)
    } else {
      const inline = rest[0]?.match(/^--api=(.+)$/)
      if (inline) {
        api = inline[1]!
        rest.shift()
      } else break
    }
  }
  return { api, rest }
}

export function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2))
}
