import type { EditorKind } from '../types'

interface Props {
  kind: EditorKind
  size?: number
  className?: string
}

export function EditorLogo({ kind, size = 20, className }: Props) {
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
  if (kind === 'vscode') {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" className={className} aria-label="VS Code">
        <rect width="24" height="24" rx="4" fill="#1e1e1e" />
        <path d="M4 6.5L14 4v16L4 17.5V6.5z" fill="#0065A9" />
        <path d="M14 4l6 3.5v9L14 20V4z" fill="#007ACC" opacity="0.85" />
        <path d="M8 9.5l3 2.5-3 2.5V9.5z" fill="#fff" />
      </svg>
    )
  }
  if (kind === 'cursor') {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" className={className} aria-label="Cursor">
        <rect width="24" height="24" rx="4" fill="#0c0c0c" />
        <path d="M5 5l14 5.5-6 1.8L10 19 5 5z" fill="#fff" />
      </svg>
    )
  }
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" className={className} aria-label="IntelliJ">
      <rect width="24" height="24" rx="4" fill="#000" />
      <path d="M4 18l8-14 8 14H4z" fill="#FE315D" />
      <path d="M7 16h10l-2-3.5H9L7 16z" fill="#fff" />
      <circle cx="12" cy="14.5" r="1.2" fill="#fff" />
    </svg>
  )
}
