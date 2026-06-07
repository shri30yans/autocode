import { useCallback, useEffect, useState } from 'react'
import type { AgentKind, AgentPromptFile, SkillSummary } from '../types'

interface SkillsPanelProps {
  agent: AgentKind
  onAgentChange: (a: AgentKind) => void
  global: SkillSummary[]
  project: SkillSummary[]
  bundled: SkillSummary[]
  onInsertSkill: (name: string) => void
  hasWorkspace: boolean
}

const AGENTS: AgentKind[] = ['claude', 'cursor', 'codex', 'opencode']

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...init })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error((body as { error?: string }).error ?? res.statusText)
  }
  return res.json() as Promise<T>
}

function SkillList({
  title,
  skills,
  onInsert,
}: {
  title: string
  skills: SkillSummary[]
  onInsert: (name: string) => void
}) {
  if (skills.length === 0) return null
  return (
    <div className="skills-group">
      <span className="workspace-path-label">{title}</span>
      <ul className="skills-list">
        {skills.map(s => (
          <li key={`${s.scope}-${s.path}`}>
            <button type="button" className="skill-item" onClick={() => onInsert(s.name)}>
              <span className="skill-name">/{s.name}</span>
              {s.explicit_only && <span className="skill-tag">invoke</span>}
              <span className="skill-desc">{s.description || s.scope}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function PromptsSection({
  agent,
  hasWorkspace,
}: {
  agent: AgentKind
  hasWorkspace: boolean
}) {
  const [promptFile, setPromptFile] = useState<AgentPromptFile | null>(null)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!hasWorkspace) {
      setPromptFile(null)
      return
    }
    let cancelled = false
    void api<AgentPromptFile>(`/api/workspace/prompts?agent=${agent}`)
      .then(data => {
        if (!cancelled) setPromptFile(data)
      })
      .catch(() => {
        if (!cancelled) setPromptFile(null)
      })
    return () => {
      cancelled = true
    }
  }, [agent, hasWorkspace])

  const openPromptFile = useCallback(async () => {
    if (!hasWorkspace) return
    setOpening(true)
    setError(null)
    try {
      await api('/api/workspace/open-file', {
        method: 'POST',
        body: JSON.stringify({ agent }),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setOpening(false)
    }
  }, [agent, hasWorkspace])

  return (
    <div className="prompts-rail">
      <div className="workspace-rail-head">
        <span className="section-label">Prompts</span>
      </div>
      {!hasWorkspace ? (
        <p className="workspace-rail-hint">Select a workspace to open agent prompt files.</p>
      ) : (
        <>
          <ul className="skills-list">
            <li>
              <button
                type="button"
                className="skill-item"
                disabled={opening}
                onClick={() => void openPromptFile()}
              >
                <span className="skill-name">{promptFile?.filename ?? (agent === 'claude' ? 'CLAUDE.md' : 'AGENTS.md')}</span>
                {promptFile && !promptFile.exists && <span className="skill-tag">new</span>}
                <span className="skill-desc">Agent instructions in workspace root</span>
              </button>
            </li>
          </ul>
          {error && <p className="workspace-rail-hint workspace-rail-error">{error}</p>}
        </>
      )}
    </div>
  )
}

export function SkillsPanel({
  agent,
  onAgentChange,
  global,
  project,
  bundled,
  onInsertSkill,
  hasWorkspace,
}: SkillsPanelProps) {
  return (
    <div className="skills-rail-wrap">
      <div className="skills-agent-row">
        {AGENTS.map(a => (
          <button
            key={a}
            type="button"
            className={agent === a ? 'skills-agent-pill active' : 'skills-agent-pill'}
            onClick={() => onAgentChange(a)}
          >
            {a}
          </button>
        ))}
      </div>

      <PromptsSection agent={agent} hasWorkspace={hasWorkspace} />

      <div className="skills-rail">
        <div className="workspace-rail-head">
          <span className="section-label">Skills</span>
        </div>

        {!hasWorkspace && <p className="workspace-rail-hint">Select a workspace to list project skills.</p>}

        <SkillList title="Bundled" skills={bundled} onInsert={onInsertSkill} />
        <SkillList title="Project" skills={project} onInsert={onInsertSkill} />
        <SkillList title="Global" skills={global} onInsert={onInsertSkill} />

        {hasWorkspace && global.length === 0 && project.length === 0 && bundled.length === 0 && (
          <p className="workspace-rail-hint">No skills found for {agent}.</p>
        )}
      </div>
    </div>
  )
}
