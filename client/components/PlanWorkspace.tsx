import { useCallback, useEffect, useRef, useState } from 'react'
import { AgentChatView } from './AgentChatView'
import { WorkflowPanel } from './WorkflowPanel'
import type { ComposerHandle } from './Composer'
import type {
  AgentKind,
  AgentProbe,
  MessageEntry,
  PlanDetail,
  SkillSummary,
  SpecTab,
} from '../types'

const SPEC_TABS: { id: SpecTab; label: string }[] = [
  { id: 'requirements.md', label: 'Requirements' },
  { id: 'design.md', label: 'Design' },
  { id: 'tasks.md', label: 'Tasks' },
]

function specContent(detail: PlanDetail, tab: SpecTab): string {
  if (tab === 'requirements.md') return detail.spec.requirements
  if (tab === 'design.md') return detail.spec.design
  return detail.spec.tasks
}

type SessionViewTab = 'chat' | 'workflow' | 'spec'

function isChatControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-chat-control]') !== null
}

interface PlanWorkspaceProps {
  detail: PlanDetail
  plannerAgent: AgentKind
  plannerModel: string
  probes: AgentProbe[]
  skills: SkillSummary[]
  prompt: string
  onPromptChange: (v: string) => void
  onSendChat: () => void
  busy: boolean
  messages: MessageEntry[]
  liveLogs: { line: string; stream: string }[]
  specTab: SpecTab
  onSpecTab: (t: SpecTab) => void
  specDraft: string
  specDirty: boolean
  specEditing: boolean
  onToggleSpecEdit: () => void
  onSpecDraft: (v: string) => void
  onSaveSpec: () => void
  onExecutionSaved: () => void
  agentRunning: boolean
  liveSubsessionId?: string | null
}

export function PlanWorkspace({
  detail,
  plannerAgent,
  plannerModel,
  probes,
  skills,
  prompt,
  onPromptChange,
  onSendChat,
  busy,
  messages,
  liveLogs,
  specTab,
  onSpecTab,
  specDraft,
  specDirty,
  specEditing,
  onToggleSpecEdit,
  onSpecDraft,
  onSaveSpec,
  onExecutionSaved,
  agentRunning,
  liveSubsessionId,
}: PlanWorkspaceProps) {
  const [viewTab, setViewTab] = useState<SessionViewTab>('chat')
  const inputRef = useRef<ComposerHandle>(null)
  const specText = specEditing ? specDraft : specContent(detail, specTab)

  const focusInput = useCallback(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    if (viewTab !== 'chat') return
    focusInput()
  }, [viewTab, detail.id, focusInput])

  function onSessionClick(e: React.MouseEvent<HTMLDivElement>) {
    if (viewTab !== 'chat') return
    if (isChatControl(e.target)) return
    focusInput()
  }

  return (
    <div
      className={`plan-workspace conductor-layout ${viewTab === 'chat' ? 'session-chat-active' : ''}`}
      onClick={onSessionClick}
    >
      <div className="conductor-tabs" data-chat-control>
        <button
          type="button"
          className={viewTab === 'chat' ? 'conductor-tab active' : 'conductor-tab'}
          onClick={() => setViewTab('chat')}
        >
          Chat
        </button>
        <button
          type="button"
          className={viewTab === 'workflow' ? 'conductor-tab active' : 'conductor-tab'}
          onClick={() => setViewTab('workflow')}
        >
          Workflow
        </button>
        <button
          type="button"
          className={viewTab === 'spec' ? 'conductor-tab active' : 'conductor-tab'}
          onClick={() => setViewTab('spec')}
        >
          Spec
        </button>
      </div>

      <div className="conductor-body">
        {viewTab === 'chat' && (
          <AgentChatView
            inputRef={inputRef}
            plannerAgent={plannerAgent}
            plannerModel={plannerModel}
            probes={probes}
            skills={skills}
            prompt={prompt}
            onChange={onPromptChange}
            onSend={onSendChat}
            busy={busy}
            messages={messages}
            liveLogs={liveLogs}
            agentRunning={agentRunning}
            liveSubsessionId={liveSubsessionId}
          />
        )}

        {viewTab === 'workflow' && (
          <WorkflowPanel
            planId={detail.id}
            detail={detail}
            currentPhase={detail.current_phase}
            busy={busy}
            onExecutionSaved={onExecutionSaved}
          />
        )}

        {viewTab === 'spec' && (
          <section className="plan-spec conductor-spec">
            <div className="plan-panel-head">
              <strong>Session spec</strong>
              <div className="spec-head-actions">
                <button type="button" className="btn btn-ghost" onClick={onToggleSpecEdit}>
                  {specEditing ? 'Preview' : 'Edit'}
                </button>
                {specEditing && (
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={busy || !specDirty}
                    onClick={onSaveSpec}
                  >
                    Save
                  </button>
                )}
              </div>
            </div>
            <p className="spec-edit-hint muted">
              <code>autocode/plans/{detail.id}/</code>
            </p>
            <div className="spec-tabs kiro-tabs">
              {SPEC_TABS.map(t => (
                <button
                  key={t.id}
                  type="button"
                  className={specTab === t.id ? 'spec-tab active' : 'spec-tab'}
                  onClick={() => onSpecTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {specEditing ? (
              <textarea
                className="spec-editor"
                value={specDraft}
                onChange={e => onSpecDraft(e.target.value)}
              />
            ) : (
              <pre className="spec-preview">{specText}</pre>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
