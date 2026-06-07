import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export interface WorkspaceState {
  activeFolder: string | null
  recentFolders: string[]
}

const MAX_RECENT = 12

export class WorkspaceStore {
  private readonly filePath: string
  private readonly pickerDefault: string

  constructor(repoRoot: string) {
    const autocodeDir = join(repoRoot, 'autocode')
    mkdirSync(autocodeDir, { recursive: true })
    this.filePath = join(autocodeDir, 'workspace.json')
    this.pickerDefault = repoRoot
  }

  load(): WorkspaceState {
    if (!existsSync(this.filePath)) {
      return { activeFolder: null, recentFolders: [] }
    }
    const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<{
      activeFolder: string | null
      recentFolders: string[]
    }>
    const recentFolders = (raw.recentFolders ?? [])
      .map(f => resolve(f))
      .filter(f => existsSync(f))
    if (raw.activeFolder == null || raw.activeFolder === '') {
      return { activeFolder: null, recentFolders }
    }
    const activeFolder = resolve(raw.activeFolder)
    if (!existsSync(activeFolder)) {
      throw new Error(`Active workspace folder missing: ${activeFolder}`)
    }
    if (!recentFolders.includes(activeFolder)) recentFolders.unshift(activeFolder)
    return { activeFolder, recentFolders: recentFolders.slice(0, MAX_RECENT) }
  }

  pickerInitialPath(): string {
    return this.load().activeFolder ?? this.pickerDefault
  }

  requireActiveFolder(): string {
    const { activeFolder } = this.load()
    if (!activeFolder) {
      throw new Error('No workspace selected — pick a folder first')
    }
    return activeFolder
  }

  setActiveFolder(folder: string): WorkspaceState {
    const resolved = resolve(folder)
    if (!existsSync(resolved)) {
      throw new Error(`Folder does not exist: ${resolved}`)
    }
    if (!statSync(resolved).isDirectory()) {
      throw new Error(`Not a directory: ${resolved}`)
    }
    const prev = this.load()
    const recentFolders = [resolved, ...prev.recentFolders.filter(f => f !== resolved)].slice(
      0,
      MAX_RECENT,
    )
    const next: WorkspaceState = { activeFolder: resolved, recentFolders }
    writeFileSync(this.filePath, JSON.stringify(next, null, 2), 'utf8')
    return next
  }
}
