import { useCallback, useEffect, useState } from 'react'

export interface AppliedPromptView {
  mode: string
  relative_label: string
  absolute_path: string
  source: 'workspace' | 'bundled'
  exists: boolean
}

export interface LanguageStackView {
  lang: string
  label: string
  root: string
  root_label: string
  markers: string[]
  commands: {
    test: string
    typecheck?: string
    lint?: string
  }
  prompts: AppliedPromptView[]
}

export interface DesignStackView {
  id: string
  label: string
  markers_matched: string[]
  prompts: AppliedPromptView[]
}

export interface WorkspaceStackProfile {
  stack_id: string
  stack_label: string
  detected_at: string
  language_count: number
  languages: LanguageStackView[]
  design: DesignStackView[]
  guided_modes: string[]
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...init })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error((body as { error?: string }).error ?? res.statusText)
  }
  return res.json() as Promise<T>
}

interface StackPanelProps {
  hasWorkspace: boolean
  activeFolder: string | null
  busy: boolean
}

function formatDetectedAt(iso: string): string {
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

function PromptChip({
  prompt,
  busy,
}: {
  prompt: AppliedPromptView
  busy: boolean
}) {
  if (!prompt.exists) return null
  return (
    <button
      type="button"
      className={`stack-prompt-chip source-${prompt.source}`}
      title={prompt.absolute_path}
      disabled={busy}
      onClick={() =>
        void api('/api/workspace/open-path', {
          method: 'POST',
          body: JSON.stringify({ path: prompt.absolute_path }),
        })
      }
    >
      <span className="stack-prompt-mode">{prompt.mode}</span>
      <span className="stack-prompt-file">{prompt.relative_label}</span>
    </button>
  )
}

export function StackPanel({ hasWorkspace, activeFolder, busy }: StackPanelProps) {
  const [profile, setProfile] = useState<WorkspaceStackProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    if (!hasWorkspace) {
      setProfile(null)
      return
    }
    const data = await api<{ profile: WorkspaceStackProfile }>('/api/workspace/stack')
    setProfile(data.profile)
    setError(null)
  }, [hasWorkspace, activeFolder])

  useEffect(() => {
    void load().catch(err => setError(err instanceof Error ? err.message : String(err)))
  }, [load])

  async function refresh() {
    setRefreshing(true)
    setError(null)
    try {
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setRefreshing(false)
    }
  }

  if (!hasWorkspace) {
    return (
      <div className="stack-panel">
        <span className="section-label">Stack</span>
        <p className="muted stack-hint">Open a workspace to auto-detect languages and applied prompts.</p>
      </div>
    )
  }

  if (!profile && !error) {
    return (
      <div className="stack-panel">
        <span className="section-label">Stack</span>
        <p className="muted">Detecting…</p>
      </div>
    )
  }

  return (
    <div className="stack-panel">
      <div className="stack-head">
        <span className="section-label">Auto detection</span>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={busy || refreshing}
          onClick={() => void refresh()}
        >
          {refreshing ? '…' : 'Refresh'}
        </button>
      </div>

      {error && <div className="stack-error">{error}</div>}

      {profile && (
        <>
          <div className="stack-summary">
            <div className="stack-summary-row">
              <span className="stack-summary-key">Stack</span>
              <span className="stack-summary-val">{profile.stack_label}</span>
            </div>
            <div className="stack-summary-row">
              <span className="stack-summary-key">Detected</span>
              <span className="stack-summary-val muted">{formatDetectedAt(profile.detected_at)}</span>
            </div>
          </div>

          {profile.language_count === 0 ? (
            <p className="muted stack-hint">
              No languages detected. Add <code>go.mod</code> or <code>package.json</code> +{' '}
              <code>tsconfig.json</code> under the workspace.
            </p>
          ) : (
            <ul className="stack-lang-list">
              {profile.languages.map(lang => (
                <li key={`${lang.lang}:${lang.root}`} className="stack-lang-row">
                  <div className="stack-lang-head">
                    <strong>{lang.label}</strong>
                    <span className="stack-lang-root">@ {lang.root_label}</span>
                  </div>
                  <div className="stack-lang-meta muted">
                    markers: {lang.markers.join(', ')}
                  </div>
                  <div className="stack-lang-cmd muted">
                    <code>{lang.commands.test}</code>
                  </div>
                  <div className="stack-prompts-label">Applied prompts</div>
                  <div className="stack-prompt-list">
                    {lang.prompts.map(p => (
                      <PromptChip key={`${lang.lang}-${p.mode}`} prompt={p} busy={busy} />
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {profile.design.length > 0 && (
            <div className="stack-design-block">
              <span className="stack-prompts-label">Design</span>
              <ul className="stack-design-list">
                {profile.design.map(d => (
                  <li key={d.id} className="stack-design-row">
                    <strong>{d.label}</strong>
                    <span className="muted stack-design-markers">
                      {d.markers_matched.join(', ')}
                    </span>
                    <div className="stack-prompt-list">
                      {d.prompts.map(p => (
                        <PromptChip key={`${d.id}-${p.mode}`} prompt={p} busy={busy} />
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  )
}
