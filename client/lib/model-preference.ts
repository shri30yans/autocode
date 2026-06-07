import type { AgentKind, AgentModelCatalog } from '@lib/types'

const STORAGE_PREFIX = 'autocode.composeModel.'

export function readStoredModel(agent: AgentKind): string | null {
  const value = localStorage.getItem(`${STORAGE_PREFIX}${agent}`)
  return value?.trim() ? value.trim() : null
}

export function writeStoredModel(agent: AgentKind, model: string): void {
  const trimmed = model.trim()
  if (trimmed) localStorage.setItem(`${STORAGE_PREFIX}${agent}`, trimmed)
  else localStorage.removeItem(`${STORAGE_PREFIX}${agent}`)
}

export function composeModelForAgent(catalog: AgentModelCatalog): string {
  if (catalog.models.length === 0) return ''
  const stored = readStoredModel(catalog.agent)
  if (stored && catalog.models.includes(stored)) return stored
  return catalog.default_model
}

export async function fetchAgentModelCatalog(agent: AgentKind): Promise<AgentModelCatalog> {
  const res = await fetch(`/api/agents/models?agent=${encodeURIComponent(agent)}`)
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(body.error ?? res.statusText)
  }
  return res.json() as Promise<AgentModelCatalog>
}
