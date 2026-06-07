import { HarnessPanel } from './HarnessPanel'
import { StackPanel } from './StackPanel'
import { SkillsPanel } from './SkillsPanel'
import type { AgentKind, SkillSummary } from '../types'

interface WorkspaceRailProps {
  recentFolders: string[]
  activeFolder: string | null
  plansPath: string | null
  busy: boolean
  onPickFolder: () => void
  onSelectFolder: (folder: string) => void
  composeAgent: AgentKind
  onAgentChange: (a: AgentKind) => void
  skillsGlobal: SkillSummary[]
  skillsProject: SkillSummary[]
  skillsBundled: SkillSummary[]
  onInsertSkill: (name: string) => void
  onHarnessSaved: () => void
}

function folderLabel(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/').filter(Boolean)
  return parts[parts.length - 1] ?? path
}

export function WorkspaceRail({
  recentFolders,
  activeFolder,
  plansPath,
  busy,
  onPickFolder,
  onSelectFolder,
  composeAgent,
  onAgentChange,
  skillsGlobal,
  skillsProject,
  skillsBundled,
  onInsertSkill,
  onHarnessSaved,
}: WorkspaceRailProps) {
  return (
    <aside className="workspace-rail">
      <div className="workspace-rail-head">
        <span className="section-label">Workspace</span>
      </div>

      <button type="button" className="btn btn-primary workspace-pick-btn" disabled={busy} onClick={onPickFolder}>
        <FolderIcon />
        Open folder…
      </button>

      {activeFolder ? (
        <div className="workspace-active">
          <div className="workspace-path-block">
            <span className="workspace-path-label">Active</span>
            <code className="workspace-path">{activeFolder}</code>
          </div>
          {plansPath && (
            <div className="workspace-path-block">
              <span className="workspace-path-label">Sessions</span>
              <code className="workspace-path">{plansPath}</code>
            </div>
          )}
        </div>
      ) : (
        <p className="workspace-rail-hint">Open a project folder to create sessions and chat with agents.</p>
      )}

      {recentFolders.length > 0 && (
        <div className="workspace-recents">
          <span className="workspace-path-label">Recent</span>
          <ul className="workspace-recent-list">
            {recentFolders.map(folder => (
              <li key={folder}>
                <button
                  type="button"
                  className={`workspace-recent-item ${activeFolder === folder ? 'active' : ''}`}
                  disabled={busy}
                  onClick={() => onSelectFolder(folder)}
                >
                  <FolderIcon />
                  <span className="workspace-recent-name">{folderLabel(folder)}</span>
                  <span className="workspace-recent-path">{folder}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <StackPanel hasWorkspace={activeFolder != null} activeFolder={activeFolder} busy={busy} />

      <HarnessPanel hasWorkspace={activeFolder != null} busy={busy} onSaved={onHarnessSaved} />

      <SkillsPanel
        agent={composeAgent}
        onAgentChange={onAgentChange}
        global={skillsGlobal}
        project={skillsProject}
        bundled={skillsBundled}
        onInsertSkill={onInsertSkill}
        hasWorkspace={activeFolder != null}
      />
    </aside>
  )
}

function FolderIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M2 4.5A1.5 1.5 0 013.5 3H6l1.5 2H12.5A1.5 1.5 0 0114 6.5v6A1.5 1.5 0 0112.5 14h-9A1.5 1.5 0 012 12.5v-8z"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  )
}
