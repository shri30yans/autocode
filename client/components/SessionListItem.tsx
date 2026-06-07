interface SessionListItemProps {
  title: string
  status: string
  selected: boolean
  pendingDelete: boolean
  busy: boolean
  onSelect: () => void
  onDeleteTap: () => void
}

function statusDotClass(status: string): string {
  if (status === 'running') return 'dot-running'
  if (status === 'completed' || status === 'done') return 'dot-done'
  if (status === 'failed' || status === 'timeout' || status === 'killed') return 'dot-failed'
  return 'dot-idle'
}

export function SessionListItem({
  title,
  status,
  selected,
  pendingDelete,
  busy,
  onSelect,
  onDeleteTap,
}: SessionListItemProps) {
  return (
    <div
      className={`session-list-item ${selected ? 'selected' : ''} ${pendingDelete ? 'delete-pending' : ''}`}
    >
      <button
        type="button"
        className={`tree-item plan session-list-select ${selected ? 'selected' : ''}`}
        onClick={onSelect}
      >
        <span className={`dot ${statusDotClass(status)}`} />
        <span className="tree-label">{title}</span>
      </button>
      <button
        type="button"
        className={`session-list-delete ${pendingDelete ? 'armed' : ''}`}
        disabled={busy}
        title={pendingDelete ? 'Tap again to delete' : 'Delete session'}
        aria-label={pendingDelete ? `Confirm delete ${title}` : `Delete session ${title}`}
        onClick={e => {
          e.stopPropagation()
          onDeleteTap()
        }}
      >
        <TrashIcon />
        {pendingDelete ? <span className="session-list-delete-label">Delete?</span> : null}
      </button>
    </div>
  )
}

function TrashIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 4.5h11M6 4.5V3.25a.75.75 0 0 1 .75-.75h2.5a.75.75 0 0 1 .75.75V4.5M5.5 4.5v8.25a.75.75 0 0 0 .75.75h3.5a.75.75 0 0 0 .75-.75V4.5"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M6.75 7v4M9.25 7v4" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  )
}
