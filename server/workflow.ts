import type {
  AgentKind,
  ExecutionConfig,
  ExecutionPhase,
  PhaseStatus,
  WorkflowAgentNode,
  WorkflowCheckNode,
  WorkflowEdge,
  WorkflowGraph,
  WorkflowLoopNode,
  WorkflowNode,
} from './types.js'
import { assertNever } from '../lib/exhaustive.js'

const AGENTS: AgentKind[] = ['claude', 'cursor', 'codex', 'opencode']

export function isAgentNode(node: WorkflowNode): node is WorkflowAgentNode {
  return node.type === 'agent'
}

export function isLoopNode(node: WorkflowNode): node is WorkflowLoopNode {
  return node.type === 'loop'
}

export function isCheckNode(node: WorkflowNode): node is WorkflowCheckNode {
  return node.type === 'check'
}

export function isStepNode(node: WorkflowNode): node is WorkflowAgentNode | WorkflowCheckNode {
  return isAgentNode(node) || isCheckNode(node)
}

function nodeMap(workflow: WorkflowGraph): Map<string, WorkflowNode> {
  return new Map(workflow.nodes.map(n => [n.id, n]))
}

export function validateWorkflow(workflow: WorkflowGraph): string[] {
  const errors: string[] = []
  const ids = new Set(workflow.nodes.map(n => n.id))
  if (!workflow.entry) errors.push('workflow.entry is required')
  if (!ids.has(workflow.entry)) errors.push(`workflow.entry "${workflow.entry}" not found in nodes`)

  for (const node of workflow.nodes) {
    if (!node.id?.trim()) errors.push('node id is required')
    if (ids.has(node.id) && workflow.nodes.filter(n => n.id === node.id).length > 1) {
      errors.push(`duplicate node id: ${node.id}`)
    }
    if (node.type === 'agent') {
      if (!AGENTS.includes(node.agent)) errors.push(`node ${node.id}: invalid agent`)
      if (!node.title?.trim()) errors.push(`node ${node.id}: title required`)
    }
    if (node.type === 'check') {
      if (!node.title?.trim()) errors.push(`node ${node.id}: title required`)
      if (!node.commands?.length) errors.push(`node ${node.id}: commands required`)
      for (const cmd of node.commands) {
        if (!cmd.trim()) errors.push(`node ${node.id}: empty command`)
      }
    }
    if (node.type === 'loop') {
      if (!node.body?.length) errors.push(`loop ${node.id}: body must list step node ids`)
      for (const childId of node.body) {
        if (!ids.has(childId)) errors.push(`loop ${node.id}: body references unknown node ${childId}`)
        const child = workflow.nodes.find(n => n.id === childId)
        if (child && !isStepNode(child)) {
          errors.push(`loop ${node.id}: body node ${childId} must be agent or check`)
        }
      }
    }
  }

  for (const edge of workflow.edges) {
    if (!ids.has(edge.from)) errors.push(`edge from unknown node: ${edge.from}`)
    if (!ids.has(edge.to)) errors.push(`edge to unknown node: ${edge.to}`)
  }

  return errors
}

/** Migrate legacy execution.yaml that only had `phases`. */
export function normalizeExecution(raw: Record<string, unknown>): ExecutionConfig {
  if (raw.workflow && typeof raw.workflow === 'object') {
    const execution = raw as unknown as ExecutionConfig
    const errors = validateWorkflow(execution.workflow)
    if (errors.length) throw new Error(`Invalid workflow: ${errors.join('; ')}`)
    return execution
  }

  const phases = raw.phases as ExecutionPhase[] | undefined
  if (!phases?.length) throw new Error('execution.yaml requires workflow or phases')

  const nodes: WorkflowNode[] = phases.map(p => ({
    id: p.id,
    type: 'agent' as const,
    title: p.title,
    agent: p.agent,
    status: p.status,
  }))
  const edges: WorkflowEdge[] = []
  for (let i = 0; i < nodes.length - 1; i++) {
    edges.push({ from: nodes[i]!.id, to: nodes[i + 1]!.id })
  }

  return {
    auto_advance: raw.auto_advance !== false,
    stuck_policy: (raw.stuck_policy as ExecutionConfig['stuck_policy']) ?? 'scrutiny',
    scrutiny: (raw.scrutiny as ExecutionConfig['scrutiny']) ?? {
      agent: 'claude',
      trigger: 'on_failure',
    },
    workflow: {
      entry: nodes[0]!.id,
      nodes,
      edges,
    },
  }
}

export function getNode(workflow: WorkflowGraph, nodeId: string): WorkflowNode {
  const node = nodeMap(workflow).get(nodeId)
  if (!node) throw new Error(`Unknown workflow node: ${nodeId}`)
  return node
}

export function getAgentNode(workflow: WorkflowGraph, nodeId: string): WorkflowAgentNode {
  const node = getNode(workflow, nodeId)
  if (!isAgentNode(node)) throw new Error(`Node ${nodeId} is not an agent node`)
  return node
}

export function getCheckNode(workflow: WorkflowGraph, nodeId: string): WorkflowCheckNode {
  const node = getNode(workflow, nodeId)
  if (!isCheckNode(node)) throw new Error(`Node ${nodeId} is not a check node`)
  return node
}

export function agentNodeAsPhase(node: WorkflowAgentNode): ExecutionPhase {
  return { id: node.id, title: node.title, agent: node.agent, status: node.status }
}

export function stepNodeAsPhase(node: WorkflowAgentNode | WorkflowCheckNode): ExecutionPhase {
  if (isCheckNode(node)) {
    return { id: node.id, title: node.title, agent: 'claude', status: node.status }
  }
  return agentNodeAsPhase(node)
}

export function listAgentNodes(workflow: WorkflowGraph): WorkflowAgentNode[] {
  return workflow.nodes.filter(isAgentNode)
}

export function listStepNodes(workflow: WorkflowGraph): (WorkflowAgentNode | WorkflowCheckNode)[] {
  return workflow.nodes.filter(isStepNode)
}

export function edgesFrom(workflow: WorkflowGraph, nodeId: string): WorkflowEdge[] {
  return workflow.edges.filter(e => e.from === nodeId)
}

export function loopContaining(workflow: WorkflowGraph, stepNodeId: string): WorkflowLoopNode | null {
  for (const node of workflow.nodes) {
    if (isLoopNode(node) && node.body.includes(stepNodeId)) return node
  }
  return null
}

export function firstBodyStep(workflow: WorkflowGraph, loop: WorkflowLoopNode): WorkflowAgentNode | WorkflowCheckNode {
  const firstId = loop.body[0]
  if (!firstId) throw new Error(`Loop ${loop.id} has empty body`)
  const node = getNode(workflow, firstId)
  if (!isStepNode(node)) throw new Error(`Loop ${loop.id} body must start with agent or check`)
  return node
}

export function nextBodyStep(
  workflow: WorkflowGraph,
  loop: WorkflowLoopNode,
  currentStepId: string,
): (WorkflowAgentNode | WorkflowCheckNode) | null {
  const idx = loop.body.indexOf(currentStepId)
  if (idx < 0) return null
  const nextId = loop.body[idx + 1]
  if (!nextId) return null
  const node = getNode(workflow, nextId)
  if (!isStepNode(node)) throw new Error(`Loop body node ${nextId} must be agent or check`)
  return node
}

function resolveStepTarget(workflow: WorkflowGraph, node: WorkflowNode): string {
  switch (node.type) {
    case 'agent':
    case 'check':
      return node.id
    case 'loop':
      return firstBodyStep(workflow, node).id
    default:
      return assertNever(node, 'Cannot run node')
  }
}

export function resolveRunnableAgent(
  workflow: WorkflowGraph,
  nodeId: string,
): { agentNodeId: string; loopId: string | null } {
  const resolved = resolveRunnableStep(workflow, nodeId)
  return { agentNodeId: resolved.stepNodeId, loopId: resolved.loopId }
}

export function resolveRunnableStep(
  workflow: WorkflowGraph,
  nodeId: string,
): { stepNodeId: string; loopId: string | null; isCheck: boolean } {
  const node = getNode(workflow, nodeId)
  switch (node.type) {
    case 'agent':
    case 'check':
      return {
        stepNodeId: node.id,
        loopId: loopContaining(workflow, node.id)?.id ?? null,
        isCheck: node.type === 'check',
      }
    case 'loop': {
      const first = firstBodyStep(workflow, node)
      return { stepNodeId: first.id, loopId: node.id, isCheck: first.type === 'check' }
    }
    default:
      return assertNever(node, 'Cannot run node')
  }
}

export function updateNodeStatus(
  workflow: WorkflowGraph,
  nodeId: string,
  status: PhaseStatus,
): WorkflowGraph {
  return {
    ...workflow,
    nodes: workflow.nodes.map(n => (n.id === nodeId ? { ...n, status } : n)),
  }
}

export function resetLoopBody(workflow: WorkflowGraph, loopId: string): WorkflowGraph {
  const loop = getNode(workflow, loopId)
  if (!isLoopNode(loop)) throw new Error(`Not a loop: ${loopId}`)
  const bodyIds = new Set(loop.body)
  return {
    ...workflow,
    nodes: workflow.nodes.map(n => {
      if (n.id === loopId && isLoopNode(n)) {
        return { ...n, iteration: (n.iteration ?? 0) + 1, status: 'running' as PhaseStatus }
      }
      if (bodyIds.has(n.id) && isStepNode(n)) {
        return { ...n, status: 'pending' as PhaseStatus }
      }
      return n
    }),
  }
}

export function tasksIncomplete(tasksMd: string): boolean {
  return /\[ \]/.test(tasksMd)
}

function resolveEdgeTarget(workflow: WorkflowGraph, edge: WorkflowEdge): string {
  return resolveStepTarget(workflow, getNode(workflow, edge.to))
}

export function resolveNextAfterAgentComplete(
  workflow: WorkflowGraph,
  completedStepId: string,
  tasksMd: string,
): string | null {
  return resolveNextAfterStepComplete(workflow, completedStepId, tasksMd)
}

export function resolveNextAfterStepComplete(
  workflow: WorkflowGraph,
  completedStepId: string,
  tasksMd: string,
): string | null {
  const loop = loopContaining(workflow, completedStepId)
  if (loop) {
    const nextInBody = nextBodyStep(workflow, loop, completedStepId)
    if (nextInBody) return nextInBody.id

    const iteration = loop.iteration ?? 0
    const max = loop.max_iterations ?? 8
    if (loop.until === 'tasks_complete' && tasksIncomplete(tasksMd) && iteration + 1 < max) {
      return loop.body[0] ?? null
    }
  }

  for (const edge of edgesFrom(workflow, completedStepId)) {
    if (edge.when === 'tasks_incomplete') {
      if (tasksIncomplete(tasksMd)) return resolveEdgeTarget(workflow, edge)
      continue
    }
    if (!edge.when || edge.when === 'always') return resolveEdgeTarget(workflow, edge)
  }
  return null
}

export function resolveEntryNodeId(workflow: WorkflowGraph): string {
  return resolveStepTarget(workflow, getNode(workflow, workflow.entry))
}
