import type { AgentKind } from '../types'

interface Props {
  kind: AgentKind
  size?: number
  className?: string
}

export function AgentLogo({ kind, size = 18, className }: Props) {
  const s = size
  if (kind === 'opencode') {
    return (
      <img
        src="/brands/opencode.svg"
        alt="OpenCode"
        width={s}
        height={s}
        className={className}
        style={{ borderRadius: 4 }}
      />
    )
  }
  if (kind === 'cursor') {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" className={className} aria-label="Cursor">
        <rect width="24" height="24" rx="5" fill="#1a1a1a" />
        <path
          d="M6 6l12 4.5-5 1.5L11 18 6 6z"
          fill="#fff"
          stroke="#fff"
          strokeWidth="0.5"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (kind === 'claude') {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" className={className} aria-label="Claude">
        <rect width="24" height="24" rx="5" fill="#CC785C" />
        <path
          d="M12 5.5c-2.8 0-5 2-5 4.5 0 1.8 1.1 3.4 2.8 4.1-.4.9-.6 1.8-.6 2.7 0 .5.4.9.9.9h3.8c.5 0 .9-.4.9-.9 0-.9-.2-1.8-.6-2.7 1.7-.7 2.8-2.3 2.8-4.1 0-2.5-2.2-4.5-5-4.5z"
          fill="#fff"
          opacity="0.95"
        />
      </svg>
    )
  }
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" className={className} aria-label="Codex">
      <rect width="24" height="24" rx="5" fill="#10A37F" />
      <circle cx="12" cy="12" r="5" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="1.8" fill="#fff" />
    </svg>
  )
}
