export interface ResolvedSpawnCommand {
  command: string
  prefixArgs: string[]
}

export interface AgentSpawnPlan {
  command: string
  args: string[]
  stdinPrompt: string | null
}
