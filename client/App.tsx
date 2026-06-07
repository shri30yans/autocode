import { useCallback, useEffect, useMemo, useState } from 'react'
import { EditorLogo } from './components/EditorLogo'
import { SessionListItem } from './components/SessionListItem'
import { PlanWorkspace } from './components/PlanWorkspace'
import { WorkspaceRail } from './components/WorkspaceRail'
import type {
  AgentJob,
  AgentKind,
  AgentProbe,
  AgentView,
  EditorKind,
  PlanDetail,
  SkillSummary,
  SpecTab,
  WorkspaceState,
} from './types'

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...init })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error((body as { error?: string }).error ?? res.statusText)
  }
  return res.json() as Promise<T>
}

function wsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  if (import.meta.env.DEV) return `${proto}://${window.location.hostname}:9480/ws`
  return `${proto}://${window.location.host}/ws`
}

function dotClass(status: string): string {
  if (status === 'running') return 'dot-running'
  if (status === 'completed' || status === 'done') return 'dot-done'
  if (status === 'failed' || status === 'timeout' || status === 'killed') return 'dot-failed'
  return 'dot-idle'
}

function specFileKey(tab: SpecTab): 'requirements' | 'design' | 'tasks' {
  if (tab === 'requirements.md') return 'requirements'
  if (tab === 'design.md') return 'design'
  return 'tasks'
}

const EDITORS: EditorKind[] = ['vscode', 'cursor', 'intellij', 'opencode']

export function App() {
  const [view, setView] = useState<AgentView | null>(null)
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null)
  const [liveSubsessionId, setLiveSubsessionId] = useState<string | null>(null)
  const [detail, setDetail] = useState<PlanDetail | null>(null)
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null)
  const [probes, setProbes] = useState<AgentProbe[]>([])
  const [liveLogs, setLiveLogs] = useState<{ line: string; stream: string; subsessionId?: string }[]>([])
  const [composePrompt, setComposePrompt] = useState('')
  const [plannerAgent, setPlannerAgent] = useState<AgentKind>('claude')
  const [plannerModel, setPlannerModel] = useState('')
  const [skillsGlobal, setSkillsGlobal] = useState<SkillSummary[]>([])
  const [skillsProject, setSkillsProject] = useState<SkillSummary[]>([])
  const [skillsBundled, setSkillsBundled] = useState<SkillSummary[]>([])
  const [specTab, setSpecTab] = useState<SpecTab>('requirements.md')
  const [specDraft, setSpecDraft] = useState('')
  const [specDirty, setSpecDirty] = useState(false)
  const [specEditing, setSpecEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [workflows, setWorkflows] = useState<
    { id: string; title: string; description: string; default?: boolean }[]
  >([])
  const [selectedWorkflowId, setSelectedWorkflowId] = useState('ship-default')

  const hasWorkspace = workspace?.activeFolder != null
  const activeFolder = workspace?.activeFolder ?? null
  const plansPath = activeFolder ? `${activeFolder}/autocode/plans` : null

  const loadView = useCallback(async () => {
    setView(await api<AgentView>('/api/agent-view'))
  }, [])

  const loadWorkspace = useCallback(async () => {
    setWorkspace(await api<WorkspaceState>('/api/workspace'))
  }, [])

  const loadHarness = useCallback(async () => {
    if (!hasWorkspace) {
      setPlannerAgent('claude')
      setPlannerModel('')
      return
    }
    const data = await api<{
      harness: { roles: { planner: { agent: AgentKind; model: string } } }
    }>('/api/workspace/harness')
    setPlannerAgent(data.harness.roles.planner.agent)
    setPlannerModel(data.harness.roles.planner.model)
  }, [hasWorkspace])

  const loadWorkflows = useCallback(async () => {
    if (!hasWorkspace) {
      setWorkflows([])
      return
    }
    const catalog = await api<{
      default_id: string
      workflows: { id: string; title: string; description: string; default?: boolean }[]
    }>('/api/workflows')
    setWorkflows(catalog.workflows)
    setSelectedWorkflowId(catalog.default_id)
  }, [hasWorkspace])

  const loadSkills = useCallback(async (agent: AgentKind) => {
    const data = await api<{
      global: SkillSummary[]
      project: SkillSummary[]
      bundled: SkillSummary[]
    }>(`/api/skills?agent=${agent}`)
    setSkillsGlobal(data.global)
    setSkillsProject(data.project)
    setSkillsBundled(data.bundled)
  }, [])

  const loadDetail = useCallback(async (id: string) => {
    try {
      const d = await api<PlanDetail>(`/api/plans/${id}`)
      setDetail(d)
      if (!specDirty) {
        setSpecDraft(d.spec[specFileKey(specTab)])
      }
    } catch (err) {
      setDetail(null)
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [specTab, specDirty])

  const loadProbes = useCallback(async () => {
    setProbes(await api<AgentProbe[]>('/api/agents/probe'))
  }, [])

  useEffect(() => {
    void loadView()
    void loadWorkspace()
    void loadProbes()
  }, [loadView, loadWorkspace, loadProbes])

  useEffect(() => {
    void loadHarness()
    void loadWorkflows()
  }, [loadHarness, loadWorkflows])

  useEffect(() => {
    void loadSkills(plannerAgent)
  }, [plannerAgent, hasWorkspace, loadSkills])

  useEffect(() => {
    if (!pendingDeleteId) return
    const timer = setTimeout(() => setPendingDeleteId(null), 4000)
    return () => clearTimeout(timer)
  }, [pendingDeleteId])

  useEffect(() => {
    if (!hasWorkspace) {
      setSelectedPlanId(null)
      setDetail(null)
    }
  }, [hasWorkspace])

  useEffect(() => {
    if (selectedPlanId) void loadDetail(selectedPlanId)
    else setDetail(null)
  }, [selectedPlanId, loadDetail])

  useEffect(() => {
    if (detail && !specDirty) {
      setSpecDraft(detail.spec[specFileKey(specTab)])
    }
  }, [specTab, detail, specDirty])

  useEffect(() => {
    const ws = new WebSocket(wsUrl())
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data as string) as {
        type: string
        view?: AgentView
        planId?: string
        job?: AgentJob
        line?: string
        stream?: string
        subsessionId?: string
      }
      if (msg.type === 'agent_view' && msg.view) {
        setView(msg.view)
        if (msg.view.workspace) {
          setWorkspace(prev => ({
            activeFolder: msg.view!.workspace!.activeFolder,
            recentFolders: msg.view!.workspace!.recentFolders,
            repoRoot: prev?.repoRoot ?? '',
          }))
        }
      }
      if (msg.type === 'plan_updated' && msg.planId) {
        void loadView()
        if (selectedPlanId === msg.planId) void loadDetail(msg.planId)
      }
      if (msg.type === 'job_log' && msg.line) {
        setLiveLogs(prev => [
          ...prev.slice(-400),
          { line: msg.line!, stream: msg.stream ?? 'stdout', subsessionId: msg.subsessionId },
        ])
      }
      if (msg.type === 'job_status' && msg.job) {
        const terminal = ['completed', 'failed', 'timeout', 'killed'].includes(msg.job.status)
        if (terminal && msg.job.planId === selectedPlanId) {
          setLiveLogs([])
          void loadDetail(msg.job.planId)
          void loadView()
        }
      }
    }
    return () => ws.close()
  }, [selectedPlanId, loadView, loadDetail])

  const activeJobSubsessionId = useMemo(() => {
    return view?.jobs?.active.find(j => j.planId === selectedPlanId)?.subsessionId ?? null
  }, [view, selectedPlanId])

  const streamSubsessionId = liveSubsessionId ?? activeJobSubsessionId

  const agentRunning = useMemo(() => {
    if ((view?.jobs?.active ?? []).some(j => j.planId === selectedPlanId)) return true
    return Boolean(
      streamSubsessionId && liveLogs.some(l => l.subsessionId === streamSubsessionId),
    )
  }, [view, selectedPlanId, streamSubsessionId, liveLogs])

  const planLiveLogs = useMemo(() => {
    if (!streamSubsessionId) return []
    return liveLogs.filter(l => l.subsessionId === streamSubsessionId)
  }, [streamSubsessionId, liveLogs])

  const allSkills = useMemo(
    () => [...skillsBundled, ...skillsProject, ...skillsGlobal],
    [skillsBundled, skillsProject, skillsGlobal],
  )

  async function createSession() {
    if (!hasWorkspace) return
    setBusy(true)
    setError(null)
    try {
      const meta = await api<{ id: string }>('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({ workflow: selectedWorkflowId }),
      })
      setComposePrompt('')
      setLiveLogs([])
      setLiveSubsessionId(null)
      await loadView()
      setSelectedPlanId(meta.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function deleteSession(planId: string) {
    if (!hasWorkspace) return
    setBusy(true)
    setError(null)
    try {
      await api(`/api/plans/${planId}`, { method: 'DELETE' })
      if (selectedPlanId === planId) {
        setSelectedPlanId(null)
        setDetail(null)
        setLiveLogs([])
        setLiveSubsessionId(null)
      }
      await loadView()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  function handleDeleteTap(planId: string) {
    if (busy) return
    if (pendingDeleteId !== planId) {
      setPendingDeleteId(planId)
      return
    }
    setPendingDeleteId(null)
    void deleteSession(planId)
  }

  async function sendChatMessage() {
    const prompt = composePrompt.trim()
    if (!selectedPlanId || !prompt) return
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ job: AgentJob }>(`/api/plans/${selectedPlanId}/chat`, {
        method: 'POST',
        body: JSON.stringify({ prompt, role: 'planner' }),
      })
      setComposePrompt('')
      setLiveLogs([])
      if (res.job?.subsessionId) setLiveSubsessionId(res.job.subsessionId)
      await loadView()
      await loadDetail(selectedPlanId)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  function insertSkill(name: string) {
    setComposePrompt(prev => (prev.trim() ? `${prev.trim()} /${name}` : `/${name}`))
  }

  async function pickProjectFolder() {
    setBusy(true)
    setError(null)
    try {
      const result = await api<WorkspaceState & { cancelled?: boolean }>('/api/workspace/pick', {
        method: 'POST',
      })
      if (result.cancelled) return
      setWorkspace(result)
      await loadView()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function selectFolder(folder: string) {
    setBusy(true)
    setError(null)
    try {
      const ws = await api<WorkspaceState>('/api/workspace', {
        method: 'POST',
        body: JSON.stringify({ folder }),
      })
      setWorkspace(ws)
      await loadView()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function saveSpec() {
    if (!selectedPlanId) return
    setBusy(true)
    setError(null)
    try {
      await api(`/api/plans/${selectedPlanId}/spec/${specTab}`, {
        method: 'PUT',
        body: JSON.stringify({ content: specDraft }),
      })
      setSpecDirty(false)
      await loadDetail(selectedPlanId)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function openEditor(editor: EditorKind) {
    if (!hasWorkspace) {
      setError('Select a workspace before opening an editor')
      return
    }
    try {
      await api('/api/editors/open', {
        method: 'POST',
        body: JSON.stringify({ editor }),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const recentFolders = workspace?.recentFolders ?? []
  const selectedPlan = useMemo(
    () => (selectedPlanId ? view?.plans.find(p => p.id === selectedPlanId) ?? null : null),
    [selectedPlanId, view?.plans],
  )

  return (
    <div className="app">
      <div className="frame">
        <aside className="sidebar">
          <div className="sidebar-section">
            <div className="section-label-row">
              <span className="section-label">Sessions</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!hasWorkspace || busy}
                onClick={() => void createSession()}
                title="New session"
              >
                <PlusIcon />
                New
              </button>
            </div>
            {hasWorkspace && workflows.length > 0 && (
              <label className="session-workflow-pick">
                <span className="session-workflow-label">Workflow</span>
                <select
                  className="session-workflow-select"
                  value={selectedWorkflowId}
                  disabled={busy}
                  onChange={e => setSelectedWorkflowId(e.target.value)}
                >
                  {workflows.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!hasWorkspace ? (
              <p className="sidebar-hint">Open a workspace folder on the right.</p>
            ) : (
              <>
                {(view?.plans ?? []).map(p => (
                  <SessionListItem
                    key={p.id}
                    title={p.title}
                    status={p.status}
                    selected={selectedPlanId === p.id}
                    pendingDelete={pendingDeleteId === p.id}
                    busy={busy}
                    onSelect={() => {
                      setPendingDeleteId(null)
                      setSelectedPlanId(p.id)
                    }}
                    onDeleteTap={() => handleDeleteTap(p.id)}
                  />
                ))}
                {(view?.plans.length ?? 0) === 0 && (
                  <p className="repo-empty">No sessions — click New to start.</p>
                )}
              </>
            )}
          </div>
        </aside>

        <main className="main">
          <div className="main-top">
            <div className="scope">
              {selectedPlan ? (
                <span className="scope-session">
                  <span className={`dot ${dotClass(selectedPlan.status)}`} />
                  <span className="scope-session-title">{detail?.title ?? selectedPlan.title}</span>
                </span>
              ) : (
                <span className="scope-local">
                  <MonitorIcon />
                  {!hasWorkspace ? 'Workspace required' : 'Autocode'}
                </span>
              )}
            </div>

            <div className="main-actions">
              <div className="editor-bar">
                {EDITORS.map(ed => (
                  <button
                    key={ed}
                    type="button"
                    className="editor-pill"
                    title={`Open in ${ed}`}
                    disabled={!hasWorkspace}
                    onClick={() => void openEditor(ed)}
                  >
                    <EditorLogo kind={ed} size={18} />
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="editor-window-link"
                disabled={!hasWorkspace}
                onClick={() => void openEditor('cursor')}
              >
                Editor Window ↗
              </button>
            </div>
          </div>

          <div className={`main-body ${selectedPlanId && detail ? 'main-body-fill' : ''}`}>
            {error && <div className="error-banner">{error}</div>}

            {!hasWorkspace ? (
              <div className="workspace-gate">
                <h1>Open a workspace</h1>
                <p>Use <strong>Open folder…</strong> on the right to choose your project directory.</p>
                <p className="muted">Sessions are stored under <code>autocode/plans/</code> inside the workspace.</p>
              </div>
            ) : !selectedPlanId ? (
              <div className="work agent-home">
                <div className="agent-home-inner">
                  <h1>Start a session</h1>
                  <p className="muted">Click <strong>New</strong> in the left sidebar to open a chat session.</p>
                  <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void createSession()}>
                    New session
                  </button>
                </div>
              </div>
            ) : detail ? (
              <PlanWorkspace
                detail={detail}
                plannerAgent={plannerAgent}
                plannerModel={plannerModel}
                probes={probes}
                skills={allSkills}
                prompt={composePrompt}
                onPromptChange={setComposePrompt}
                onSendChat={() => void sendChatMessage()}
                busy={busy}
                messages={detail.messages}
                liveLogs={planLiveLogs}
                agentRunning={agentRunning}
                liveSubsessionId={streamSubsessionId}
                specTab={specTab}
                onSpecTab={t => {
                  setSpecTab(t)
                  setSpecDirty(false)
                }}
                specDraft={specDraft}
                specDirty={specDirty}
                specEditing={specEditing}
                onToggleSpecEdit={() => setSpecEditing(v => !v)}
                onSpecDraft={v => {
                  setSpecDraft(v)
                  setSpecDirty(true)
                }}
                onSaveSpec={() => void saveSpec()}
                onExecutionSaved={() => {
                  if (selectedPlanId) void loadDetail(selectedPlanId)
                }}
              />
            ) : (
              <div className="empty">Loading session…</div>
            )}
          </div>
        </main>

        <WorkspaceRail
          recentFolders={recentFolders}
          activeFolder={activeFolder}
          plansPath={plansPath}
          busy={busy}
          onPickFolder={() => void pickProjectFolder()}
          onSelectFolder={folder => void selectFolder(folder)}
          composeAgent={plannerAgent}
          onAgentChange={() => {}}
          skillsGlobal={skillsGlobal}
          skillsProject={skillsProject}
          skillsBundled={skillsBundled}
          onInsertSkill={insertSkill}
          onHarnessSaved={() => void loadHarness()}
        />
      </div>
    </div>
  )
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M8 3v10M3 8h10" />
    </svg>
  )
}

function MonitorIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <rect x="2" y="3" width="12" height="8" rx="1" />
      <path d="M6 14h4" />
    </svg>
  )
}
