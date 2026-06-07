import type { AgentKind, AgentModelCatalog, AgentModelFields } from './types.js'

export type { AgentModelFields }

export function modelFlagFor(agent: AgentKind, fields: AgentModelFields): string {
  if (fields.modelFlag) return fields.modelFlag
  return agent === 'codex' ? '-m' : '--model'
}

export function normalizeAgentModelFields(raw: {
  modelFlag?: string
  defaultModel?: string
  models?: string[]
}): AgentModelFields {
  const models = raw.models ?? []
  const defaultModel = raw.defaultModel ?? ''
  if (models.length > 0 && !defaultModel) {
    throw new Error('defaultModel is required when models is non-empty')
  }
  if (defaultModel && models.length > 0 && !models.includes(defaultModel)) {
    throw new Error('defaultModel must be listed in models')
  }
  return { modelFlag: raw.modelFlag, defaultModel, models }
}

export function agentModelCatalog(agent: AgentKind, cfg: AgentModelFields): AgentModelCatalog {
  return {
    agent,
    models: [...cfg.models],
    default_model: cfg.defaultModel,
    model_flag: modelFlagFor(agent, cfg),
  }
}

export function withoutModelFlags(args: string[], flag: string): string[] {
  const flags = new Set([flag, '--model', '-m'])
  const out: string[] = []
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!
    if (flags.has(arg)) {
      i += 1
      continue
    }
    out.push(arg)
  }
  return out
}

export function withModelArg(
  agent: AgentKind,
  cfg: AgentModelFields,
  args: string[],
  model: string,
): string[] {
  const trimmed = model.trim()
  if (!trimmed) {
    throw new Error('model is required for withModelArg')
  }
  const flag = modelFlagFor(agent, cfg)
  return [...withoutModelFlags(args, flag), flag, trimmed]
}

export function resolveJobModel(cfg: AgentModelFields, requested?: string): string | null {
  if (cfg.models.length === 0) {
    if (requested?.trim()) {
      throw new Error('model cannot be set for this agent — configure models in config.json')
    }
    return null
  }
  const chosen = requested?.trim() || cfg.defaultModel
  if (!chosen) {
    throw new Error('model is required')
  }
  if (!cfg.models.includes(chosen)) {
    throw new Error(`model not allowed: ${chosen}`)
  }
  return chosen
}
