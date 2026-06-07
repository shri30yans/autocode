import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { AgentLogo } from './AgentLogo'
import type { AgentKind, AgentProbe, SkillSummary } from '../types'

interface ComposerProps {
  plannerAgent: AgentKind
  plannerModel: string
  probes: AgentProbe[]
  value: string
  onChange: (v: string) => void
  onSend: () => void
  busy: boolean
  skills: SkillSummary[]
}

export interface ComposerHandle {
  focus: () => void
}

export const Composer = forwardRef<ComposerHandle, ComposerProps>(function Composer(
  {
    plannerAgent,
    plannerModel,
    probes,
    value,
    onChange,
    onSend,
    busy,
    skills,
  },
  ref,
) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [menu, setMenu] = useState<
    | { kind: 'file'; items: string[]; start: number }
    | { kind: 'skill'; items: SkillSummary[]; start: number }
    | null
  >(null)
  const [fileHits, setFileHits] = useState<string[]>([])
  const [selectedIndex, setSelectedIndex] = useState(0)
  const menuRef = useRef<HTMLDivElement>(null)

  useImperativeHandle(ref, () => ({
    focus: () => textareaRef.current?.focus(),
  }))

  const resize = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [])

  useEffect(() => {
    resize()
  }, [value, resize])

  const fetchFiles = useCallback(async (q: string) => {
    const res = await fetch(`/api/workspace/files?q=${encodeURIComponent(q)}&limit=20`)
    if (!res.ok) throw new Error('file search failed')
    return res.json() as Promise<string[]>
  }, [])

  useEffect(() => {
    if (menu?.kind !== 'file') return
    const q = value.slice(menu.start + 1).split(/\s/)[0] ?? ''
    let active = true
    void fetchFiles(q)
      .then(hits => {
        if (active) setFileHits(hits)
      })
      .catch(() => {
        if (active) setFileHits([])
      })
    return () => {
      active = false
    }
  }, [menu, value, fetchFiles])

  useEffect(() => {
    setSelectedIndex(0)
  }, [menu?.kind, menu?.start, fileHits, menu?.kind === 'skill' ? menu?.items.length : 0])

  useEffect(() => {
    if (!menu) return
    menuRef.current
      ?.querySelector(`[data-menu-idx="${selectedIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [menu, selectedIndex, fileHits])

  function updateMenu(next: string, cursor: number) {
    const before = next.slice(0, cursor)
    const atMatch = before.match(/@([^\s@]*)$/)
    if (atMatch) {
      setMenu({ kind: 'file', items: fileHits, start: cursor - atMatch[0].length })
      return
    }
    const slashMatch = before.match(/\/([a-z0-9-]*)$/i)
    if (slashMatch) {
      const q = slashMatch[1]!.toLowerCase()
      const filtered = skills.filter(s => s.name.includes(q))
      setMenu({ kind: 'skill', items: filtered, start: cursor - slashMatch[0].length })
      return
    }
    setMenu(null)
  }

  function insertToken(token: string) {
    if (!menu || !textareaRef.current) return
    const cursor = textareaRef.current.selectionStart
    const head = value.slice(0, menu.start)
    const tail = value.slice(cursor)
    const next = `${head}${token} ${tail}`
    onChange(next)
    setMenu(null)
    setSelectedIndex(0)
    requestAnimationFrame(() => {
      const pos = head.length + token.length + 1
      textareaRef.current?.setSelectionRange(pos, pos)
      textareaRef.current?.focus()
    })
  }

  function menuTokens(): string[] {
    if (!menu) return []
    if (menu.kind === 'file') return fileHits.map(f => `@${f}`)
    return menu.items.map(s => `/${s.name}`)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !menu) {
      e.preventDefault()
      if (!busy && value.trim()) onSend()
      return
    }
    if (e.key === 'Escape') {
      setMenu(null)
      return
    }
    if (!menu) return

    const tokens = menuTokens()
    if (tokens.length === 0) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(i => (i + 1) % tokens.length)
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(i => (i - 1 + tokens.length) % tokens.length)
      return
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      insertToken(tokens[selectedIndex]!)
    }
  }

  const canSend = !busy && value.trim().length > 0
  const plannerProbe = probes.find(p => p.kind === plannerAgent)
  const plannerLabel = plannerModel ? `${plannerAgent} · ${plannerModel}` : plannerAgent

  return (
    <div className="chat-input" data-chat-control>
      {menu && (
        <div className="chat-input-menu" ref={menuRef} data-chat-control>
          {menu.kind === 'file' &&
            (fileHits.length === 0 ? (
              <span className="chat-input-menu-empty">No files</span>
            ) : (
              fileHits.map((f, idx) => (
                <button
                  key={f}
                  type="button"
                  data-menu-idx={idx}
                  className={idx === selectedIndex ? 'chat-input-menu-item active' : 'chat-input-menu-item'}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => insertToken(`@${f}`)}
                >
                  @{f}
                </button>
              ))
            ))}
          {menu.kind === 'skill' &&
            (menu.items.length === 0 ? (
              <span className="chat-input-menu-empty">No skills</span>
            ) : (
              menu.items.map((s, idx) => (
                <button
                  key={`${s.scope}-${s.path}`}
                  type="button"
                  data-menu-idx={idx}
                  className={idx === selectedIndex ? 'chat-input-menu-item active' : 'chat-input-menu-item'}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => insertToken(`/${s.name}`)}
                >
                  /{s.name}
                </button>
              ))
            ))}
        </div>
      )}

      <div className="chat-input-box">
        <textarea
          ref={textareaRef}
          className="chat-input-field"
          placeholder="Message…"
          value={value}
          rows={1}
          disabled={busy}
          onChange={e => {
            onChange(e.target.value)
            updateMenu(e.target.value, e.target.selectionStart)
          }}
          onKeyDown={handleKeyDown}
          onClick={e => updateMenu(value, e.currentTarget.selectionStart)}
        />

        <div className="chat-input-toolbar">
          <div className="chat-input-toolbar-left">
            <div className="chat-harness-badge" title="Planner role from workspace harness">
              <AgentLogo kind={plannerAgent} size={14} />
              <span className="chat-harness-role">Planner</span>
              <span className="chat-harness-binding">{plannerLabel}</span>
              {plannerProbe && !plannerProbe.installed && (
                <span className="chat-agent-unavailable">unavailable</span>
              )}
            </div>
          </div>

          <button
            type="button"
            className={`chat-send-btn ${canSend ? 'ready' : ''}`}
            disabled={!canSend}
            onClick={onSend}
            title="Send"
            aria-label="Send message"
          >
            <SendIcon />
          </button>
        </div>
      </div>
    </div>
  )
})

function SendIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M8 12V4M8 4l-4 4M8 4l4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
