import type { AgentKind } from '../types'

const STORAGE_PREFIX = 'autocode.composeModel.'

export function readStoredModel(agent: AgentKind): string | null {
  try {
    const value = localStorage.getItem(`${STORAGE_PREFIX}${agent}`)
    return value?.trim() ? value : null
  } catch {
    return null
  }
}

export function writeStoredModel(agent: AgentKind, model: string): void {
  try {
    const trimmed = model.trim()
    if (trimmed) localStorage.setItem(`${STORAGE_PREFIX}${agent}`, trimmed)
    else localStorage.removeItem(`${STORAGE_PREFIX}${agent}`)
  } catch {
    /* storage unavailable */
  }
}

export interface AgentModelOptions {
  agent: AgentKind
  models: string[]
  default_model: string
  model_flag: string
}

export async function fetchAgentModels(agent: AgentKind): Promise<AgentModelOptions> {
  const res = await fetch(`/api/agents/models?agent=${encodeURIComponent(agent)}`)
  if (!res.ok) {
    throw new Error('Failed to load models')
  }
  return res.json() as Promise<AgentModelOptions>
}

export function resolveComposeModel(
  options: AgentModelOptions,
  stored: string | null,
): string {
  if (stored && (options.models.length === 0 || options.models.includes(stored))) {
    return stored
  }
  if (options.default_model) return options.default_model
  return options.models[0] ?? ''
}
