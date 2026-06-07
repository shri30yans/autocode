import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { HarnessStore } from './harnessStore.js'

const MEMORY_HEADER = `# Workspace memory

Learnings and conventions for this project. Agents append via \`autocode memory append\`.
Do not put secrets here.

## Entries

`

export class MemoryStore {
  constructor(
    private readonly getWorkspace: () => string,
    private readonly harness: HarnessStore,
  ) {}

  filePath(): string {
    return join(this.getWorkspace(), 'autocode', 'memory.md')
  }

  isEnabled(): boolean {
    return this.harness.read().memory.enabled
  }

  read(): string {
    const path = this.filePath()
    if (!existsSync(path)) {
      mkdirSync(join(this.getWorkspace(), 'autocode'), { recursive: true })
      writeFileSync(path, MEMORY_HEADER, 'utf8')
      return MEMORY_HEADER
    }
    return readFileSync(path, 'utf8')
  }

  write(content: string): void {
    if (!content.trim()) {
      throw new Error('memory content cannot be empty')
    }
    mkdirSync(join(this.getWorkspace(), 'autocode'), { recursive: true })
    writeFileSync(this.filePath(), content.endsWith('\n') ? content : `${content}\n`, 'utf8')
  }

  append(text: string): void {
    const line = text.trim()
    if (!line) throw new Error('text required')
    const stamp = new Date().toISOString().slice(0, 10)
    const entry = `- ${stamp}: ${line}\n`
    if (!existsSync(this.filePath())) {
      this.write(MEMORY_HEADER + entry)
      return
    }
    appendFileSync(this.filePath(), entry, 'utf8')
  }

  promptExcerpt(maxChars = 4000): string | null {
    if (!this.isEnabled()) return null
    const raw = this.read().trim()
    if (raw.length <= MEMORY_HEADER.trim().length) return null
    if (raw.length <= maxChars) return raw
    return `…\n${raw.slice(-maxChars)}`
  }
}
