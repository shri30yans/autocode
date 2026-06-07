import { useCallback, useEffect, useState } from 'react'
import { AgentLogo } from './AgentLogo'
import type {
  AgentKind,
  ExecutionConfig,
  PlanDetail,
  WorkflowNodePreview,
} from '../types'

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...init })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error((body as { error?: string }).error ?? res.statusText)
  }
  return res.json() as Promise<T>
}

function badge(status: string) {
  const cls =
    status === 'running'
      ? 'badge-running'
      : status === 'done' || status === 'completed'
        ? 'badge-done'
        : status === 'failed'
          ? 'badge-failed'
          : 'badge-idle'
  return <span className={`badge ${cls}`}>{status}</span>
}

interface WorkflowPanelProps {
  planId: string
  detail: PlanDetail
  currentPhase: string
  busy: boolean
  onExecutionSaved: () => void
}

export function WorkflowPanel({ planId, detail, currentPhase, busy, onExecutionSaved }: WorkflowPanelProps) {
  const [view, setView] = useState<'graph' | 'yaml'>('graph')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [preview, setPreview] = useState<WorkflowNodePreview | null>(null)
  const [yamlDraft, setYamlDraft] = useState('')
  const [yamlDirty, setYamlDirty] = useState(false)
  const [yamlError, setYamlError] = useState<string | null>(null)

  const workflow = detail.execution.workflow

  const loadYaml = useCallback(async () => {
    const data = await api<{ yaml: string }>(`/api/plans/${planId}/execution/yaml`)
    setYamlDraft(data.yaml)
    setYamlDirty(false)
    setYamlError(null)
  }, [planId])

  useEffect(() => {
    if (view === 'yaml') void loadYaml()
  }, [view, loadYaml, detail.current_phase, detail.status])

  useEffect(() => {
    if (!selectedNodeId) {
      setPreview(null)
      return
    }
    void api<WorkflowNodePreview>(`/api/plans/${planId}/workflow/nodes/${selectedNodeId}/preview`)
      .then(setPreview)
      .catch(() => setPreview(null))
  }, [planId, selectedNodeId, detail.current_phase, detail.messages.length, detail.status])

  async function saveYaml() {
    setYamlError(null)
    try {
      await api<ExecutionConfig>(`/api/plans/${planId}/execution/yaml`, {
        method: 'PUT',
        body: JSON.stringify({ yaml: yamlDraft }),
      })
      setYamlDirty(false)
      onExecutionSaved()
    } catch (err) {
      setYamlError(err instanceof Error ? err.message : String(err))
    }
  }

  const loopNodes = workflow.nodes.filter(n => n.type === 'loop')
  const agentNodes = workflow.nodes.filter(n => n.type === 'agent')
  const checkNodes = workflow.nodes.filter(n => n.type === 'check')
  const stepById = (id: string) =>
    agentNodes.find(n => n.id === id) ?? checkNodes.find(n => n.id === id)

  return (
    <section className="workflow-panel">
      <div className="plan-panel-head">
        <strong>Workflow</strong>
        <div className="workflow-head-actions">
          <button
            type="button"
            className={view === 'graph' ? 'btn btn-ghost active' : 'btn btn-ghost'}
            onClick={() => setView('graph')}
          >
            Graph
          </button>
          <button
            type="button"
            className={view === 'yaml' ? 'btn btn-ghost active' : 'btn btn-ghost'}
            onClick={() => setView('yaml')}
          >
            YAML
          </button>
        </div>
      </div>

      {view === 'yaml' ? (
        <div className="workflow-yaml">
          <p className="muted workflow-yaml-hint">
            Canonical workflow definition. Humans and agents edit this file; the graph view renders from it.
          </p>
          {yamlError && <div className="workflow-yaml-error">{yamlError}</div>}
          <textarea
            className="workflow-yaml-editor"
            value={yamlDraft}
            onChange={e => {
              setYamlDraft(e.target.value)
              setYamlDirty(true)
            }}
            spellCheck={false}
          />
          <button className="btn btn-primary" type="button" disabled={busy || !yamlDirty} onClick={() => void saveYaml()}>
            Save execution.yaml
          </button>
        </div>
      ) : (
        <div className="workflow-graph-layout">
          <div className="workflow-graph">
            {workflow.edges
              .filter(e => workflow.nodes.some(n => n.id === e.from && n.type === 'agent'))
              .map(edge => (
                <div key={`${edge.from}-${edge.to}-${edge.when ?? 'always'}`} className="workflow-edge-label muted">
                  {edge.from} → {edge.to}
                  {edge.when ? ` (${edge.when})` : ''}
                </div>
              ))}

            {loopNodes.map(loop => (
              <div key={loop.id} className="workflow-loop-group">
                <button
                  type="button"
                  className={`workflow-node loop ${selectedNodeId === loop.id ? 'selected' : ''} ${currentPhase === loop.id ? 'current' : ''}`}
                  onClick={() => setSelectedNodeId(loop.id)}
                >
                  <span className="workflow-node-type">loop</span>
                  <span className="workflow-node-title">{loop.title}</span>
                  {badge(loop.status)}
                  <span className="muted workflow-node-meta">
                    {loop.body.join(' → ')} · max {loop.max_iterations}
                  </span>
                </button>
                <div className="workflow-loop-body">
                  {loop.body.map(nodeId => {
                    const node = stepById(nodeId)
                    if (!node) return null
                    if (node.type === 'check') {
                      return (
                        <button
                          key={node.id}
                          type="button"
                          className={`workflow-node check ${selectedNodeId === node.id ? 'selected' : ''} ${currentPhase === node.id ? 'current' : ''}`}
                          onClick={() => setSelectedNodeId(node.id)}
                        >
                          <span className="workflow-node-type">check</span>
                          <span className="workflow-node-title">{node.title}</span>
                          {badge(node.status)}
                        </button>
                      )
                    }
                    return (
                      <button
                        key={node.id}
                        type="button"
                        className={`workflow-node agent ${selectedNodeId === node.id ? 'selected' : ''} ${currentPhase === node.id ? 'current' : ''}`}
                        onClick={() => setSelectedNodeId(node.id)}
                      >
                        <AgentLogo kind={node.agent as AgentKind} size={16} />
                        <span className="workflow-node-title">{node.title}</span>
                        {badge(node.status)}
                        {node.mode && <span className="workflow-skill-pill">{node.mode}</span>}
                        {node.mode && <span className="workflow-skill-pill">{node.mode}</span>}
                  {node.skill && <span className="workflow-skill-pill">/{node.skill}</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}

            {agentNodes
              .filter(n => !loopNodes.some(loop => loop.body.includes(n.id)))
              .map(node => (
                <button
                  key={node.id}
                  type="button"
                  className={`workflow-node agent ${selectedNodeId === node.id ? 'selected' : ''} ${currentPhase === node.id ? 'current' : ''}`}
                  onClick={() => setSelectedNodeId(node.id)}
                >
                  <AgentLogo kind={node.agent as AgentKind} size={16} />
                  <span className="workflow-node-title">{node.title}</span>
                  {badge(node.status)}
                  {node.mode && <span className="workflow-skill-pill">{node.mode}</span>}
                  {node.skill && <span className="workflow-skill-pill">/{node.skill}</span>}
                </button>
              ))}
          </div>

          <aside className="workflow-node-detail">
            {!selectedNodeId || !preview ? (
              <p className="muted">Click an agent or loop node to inspect prompt, skills, and runs.</p>
            ) : (
              <>
                <div className="workflow-detail-head">
                  <strong>{preview.title}</strong>
                  {preview.agent && <AgentLogo kind={preview.agent} size={18} />}
                  {badge(preview.subsessions[0]?.status ?? 'idle')}
                </div>

                {preview.skill && (
                  <div className="workflow-detail-section">
                    <span className="workflow-detail-label">Skill</span>
                    <code>/{preview.skill}</code>
                    {preview.skill_scope && <span className="muted"> · {preview.skill_scope}</span>}
                  </div>
                )}

                {preview.refs.length > 0 && (
                  <div className="workflow-detail-section">
                    <span className="workflow-detail-label">Referenced context</span>
                    <div className="workflow-ref-list">
                      {preview.refs.map((r, i) => (
                        <span key={i} className="chat-ref-pill">
                          {r.kind === 'file' ? `@${r.path}` : `/${r.name}`}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="workflow-detail-section">
                  <span className="workflow-detail-label">Prompt sent to agent</span>
                  <pre className="workflow-prompt-preview">{preview.prompt}</pre>
                </div>

                {preview.subsessions.length > 0 && (
                  <div className="workflow-detail-section">
                    <span className="workflow-detail-label">Runs</span>
                    <ul className="workflow-run-list">
                      {preview.subsessions.map(sub => (
                        <li key={sub.id}>
                          <AgentLogo kind={sub.agent} size={12} />
                          <span>{sub.phase_title}</span>
                          {badge(sub.status)}
                          <span className="muted">{sub.work}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      )}
    </section>
  )

}
