import { useCallback, useEffect, useState } from 'react'
import { AgentLogo } from './AgentLogo'
import type { AgentKind, AgentModelCatalog } from '../types'

const AGENTS: AgentKind[] = ['claude', 'cursor', 'codex', 'opencode']

export type HarnessRole = 'planner' | 'implement' | 'test' | 'qa' | 'scrutiny' | 'merge'

export interface RoleBinding {
  agent: AgentKind
  model: string
}

export interface WorkspaceHarness {
  roles: Record<HarnessRole, RoleBinding>
  memory: { enabled: boolean }
}

const ROLE_META: { id: HarnessRole; label: string; hint: string }[] = [
  { id: 'planner', label: 'Planner', hint: 'Chat + spec' },
  { id: 'implement', label: 'Implement', hint: 'Clean code diffs' },
  { id: 'test', label: 'Test', hint: 'Write/run tests' },
  { id: 'qa', label: 'QA', hint: 'Adversarial review' },
  { id: 'scrutiny', label: 'Scrutiny', hint: 'Failure recovery' },
  { id: 'merge', label: 'Merge', hint: 'PR + git hygiene' },
]

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...init })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error((body as { error?: string }).error ?? res.statusText)
  }
  return res.json() as Promise<T>
}

interface HarnessPanelProps {
  hasWorkspace: boolean
  busy: boolean
  onSaved: () => void
}

export function HarnessPanel({ hasWorkspace, busy, onSaved }: HarnessPanelProps) {
  const [harness, setHarness] = useState<WorkspaceHarness | null>(null)
  const [catalogs, setCatalogs] = useState<Partial<Record<AgentKind, AgentModelCatalog>>>({})
  const [memoryContent, setMemoryContent] = useState('')
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!hasWorkspace) {
      setHarness(null)
      return
    }
    const data = await api<{ harness: WorkspaceHarness; catalogs: Record<AgentKind, AgentModelCatalog> }>(
      '/api/workspace/harness',
    )
    setHarness(data.harness)
    setCatalogs(data.catalogs)
    setDirty(false)
    setError(null)
    const mem = await api<{ content: string; enabled: boolean }>('/api/workspace/memory')
    setMemoryContent(mem.content)
  }, [hasWorkspace])

  useEffect(() => {
    void load().catch(err => setError(err instanceof Error ? err.message : String(err)))
  }, [load])

  function updateRole(role: HarnessRole, patch: Partial<RoleBinding>) {
    if (!harness) return
    setHarness({
      ...harness,
      roles: {
        ...harness.roles,
        [role]: { ...harness.roles[role], ...patch },
      },
    })
    setDirty(true)
  }

  async function saveHarness() {
    if (!harness) return
    setError(null)
    try {
      await api('/api/workspace/harness', { method: 'PUT', body: JSON.stringify(harness) })
      setDirty(false)
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function saveMemory() {
    setError(null)
    try {
      await api('/api/workspace/memory', { method: 'PUT', body: JSON.stringify({ content: memoryContent }) })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  if (!hasWorkspace) {
    return (
      <div className="harness-panel">
        <span className="section-label">Harness</span>
        <p className="muted harness-hint">Open a workspace to configure agent roles and models.</p>
      </div>
    )
  }

  if (!harness) {
    return (
      <div className="harness-panel">
        <span className="section-label">Harness</span>
        <p className="muted">Loading…</p>
      </div>
    )
  }

  return (
    <div className="harness-panel">
      <div className="harness-head">
        <span className="section-label">Harness</span>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !dirty} onClick={() => void saveHarness()}>
          Save
        </button>
      </div>
      <p className="muted harness-hint">Agent + model per role. Agents call <code>--role</code>, never <code>--model</code>.</p>
      {error && <div className="harness-error">{error}</div>}

      <ul className="harness-role-list">
        {ROLE_META.map(({ id, label, hint }) => {
          const binding = harness.roles[id]
          const catalog = catalogs[binding.agent]
          const models = catalog?.models ?? []
          return (
            <li key={id} className="harness-role-row">
              <div className="harness-role-label">
                <strong>{label}</strong>
                <span className="muted">{hint}</span>
              </div>
              <div className="harness-role-fields">
                <select
                  className="harness-select"
                  value={binding.agent}
                  disabled={busy}
                  onChange={e => updateRole(id, { agent: e.target.value as AgentKind, model: '' })}
                >
                  {AGENTS.map(a => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                {models.length > 0 ? (
                  <select
                    className="harness-select"
                    value={binding.model || catalog?.default_model || models[0]}
                    disabled={busy}
                    onChange={e => updateRole(id, { model: e.target.value })}
                  >
                    {models.map(m => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="muted harness-no-model">default</span>
                )}
                <AgentLogo kind={binding.agent} size={16} />
              </div>
            </li>
          )
        })}
      </ul>

      <label className="harness-memory-toggle">
        <input
          type="checkbox"
          checked={harness.memory.enabled}
          disabled={busy}
          onChange={e => {
            setHarness({ ...harness, memory: { enabled: e.target.checked } })
            setDirty(true)
          }}
        />
        Workspace memory in prompts
      </label>

      <button type="button" className="btn btn-ghost btn-sm harness-memory-toggle-btn" onClick={() => setMemoryOpen(v => !v)}>
        {memoryOpen ? 'Hide memory' : 'Edit memory.md'}
      </button>
      {memoryOpen && (
        <div className="harness-memory-editor">
          <textarea
            className="harness-memory-textarea"
            value={memoryContent}
            onChange={e => setMemoryContent(e.target.value)}
            spellCheck={false}
          />
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void saveMemory()}>
            Save memory
          </button>
        </div>
      )}
    </div>
  )
}

export function plannerBinding(harness: WorkspaceHarness | null): RoleBinding | null {
  return harness?.roles.planner ?? null
}
