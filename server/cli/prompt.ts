import type { AgentConfig } from '../types.js'
import type { AgentSpawnPlan } from './types.js'

export function buildSpawnArgs(agentCfg: AgentConfig, prompt: string): AgentSpawnPlan {
  const args = [...agentCfg.args]
  if (agentCfg.promptViaStdin) {
    return { command: agentCfg.command, args, stdinPrompt: prompt }
  }
  if (agentCfg.promptAsArg) {
    if (agentCfg.promptFlag) {
      args.push(agentCfg.promptFlag, prompt)
    } else {
      args.push(prompt)
    }
    return { command: agentCfg.command, args, stdinPrompt: null }
  }
  if (agentCfg.promptFlag) {
    args.push(agentCfg.promptFlag, prompt)
    return { command: agentCfg.command, args, stdinPrompt: null }
  }
  throw new Error('Agent config must set promptViaStdin, promptAsArg, or promptFlag')
}
