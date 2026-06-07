import { useEffect, useRef, type RefObject } from 'react'
import { parseAgentOutput } from '@lib/output'
import { parseLogLines } from '@lib/log-line'
import { Composer, type ComposerHandle } from './Composer'
import { AgentReplyMetaBar } from './AgentReplyMetaBar'
import type { AgentKind, AgentProbe, MessageEntry, SkillSummary } from '../types'

interface AgentChatViewProps {
  inputRef: RefObject<ComposerHandle>
  plannerAgent: AgentKind
  plannerModel: string
  probes: AgentProbe[]
  skills: SkillSummary[]
  prompt: string
  onChange: (v: string) => void
  onSend: () => void
  busy: boolean
  messages: MessageEntry[]
  liveLogs: { line: string; stream: string }[]
  agentRunning: boolean
  liveSubsessionId?: string | null
}

function roleLabel(role: MessageEntry['role']): string {
  if (role === 'user') return 'You'
  if (role === 'assistant') return 'Agent'
  return 'System'
}

export function AgentChatView({
  inputRef,
  plannerAgent,
  plannerModel,
  probes,
  skills,
  prompt,
  onChange,
  onSend,
  busy,
  messages,
  liveLogs,
  agentRunning,
  liveSubsessionId,
}: AgentChatViewProps) {
  const endRef = useRef<HTMLDivElement>(null)
  const persistedLiveReply = liveSubsessionId
    ? messages.some(m => m.role === 'assistant' && m.subsession_id === liveSubsessionId)
    : false
  const showLiveRow = agentRunning && !persistedLiveReply
  const streaming = showLiveRow
    ? parseAgentOutput(parseLogLines(liveLogs), plannerAgent)
    : null

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, liveLogs, showLiveRow, streaming?.reply])

  return (
    <section className="agent-chat-view">
      <div className="chat-thread agent-chat-thread">
        {messages.map(msg => (
          <div key={msg.id} className={`chat-row chat-row-${msg.role}`}>
            <div className="chat-row-label">{roleLabel(msg.role)}</div>
            <div className="chat-row-body">
              <div className="chat-row-text">{msg.text}</div>
              {msg.meta ? <AgentReplyMetaBar meta={msg.meta} /> : null}
              {msg.refs && msg.refs.length > 0 && (
                <div className="chat-refs">
                  {msg.refs.map((r, i) => (
                    <span key={i} className="chat-ref-pill">
                      {r.kind === 'file' ? `@${r.path}` : `/${r.name}`}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {showLiveRow && (
          <div className="chat-row chat-row-assistant chat-row-live">
            <div className="chat-row-label">Agent</div>
            <div className="chat-row-body">
              {streaming?.reply ? (
                <div className="chat-row-text">{streaming.reply}</div>
              ) : (
                <div className="chat-row-text chat-row-pending">Running…</div>
              )}
              {streaming?.meta ? <AgentReplyMetaBar meta={streaming.meta} /> : null}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <Composer
        ref={inputRef}
        plannerAgent={plannerAgent}
        plannerModel={plannerModel}
        probes={probes}
        value={prompt}
        onChange={onChange}
        onSend={onSend}
        busy={busy}
        skills={skills}
      />
    </section>
  )
}
