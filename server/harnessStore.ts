import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  defaultHarness,
  parseHarnessJson,
  resolveRoleBinding,
  type HarnessRole,
  type ResolvedHarnessRole,
  type WorkspaceHarness,
} from '../lib/harness.js'
import { resolveJobModel } from '../lib/agent-model.js'
import type { AutocodeConfig } from './types.js'

export class HarnessStore {
  constructor(private readonly getWorkspace: () => string) {}

  filePath(): string {
    return join(this.getWorkspace(), 'autocode', 'harness.json')
  }

  read(): WorkspaceHarness {
    const path = this.filePath()
    mkdirSync(join(this.getWorkspace(), 'autocode'), { recursive: true })
    if (!existsSync(path)) {
      const initial = defaultHarness()
      this.write(initial)
      return initial
    }
    return parseHarnessJson(JSON.parse(readFileSync(path, 'utf8')))
  }

  write(harness: WorkspaceHarness): WorkspaceHarness {
    const parsed = parseHarnessJson(harness)
    writeFileSync(this.filePath(), `${JSON.stringify(parsed, null, 2)}\n`, 'utf8')
    return parsed
  }

  resolve(role: HarnessRole, config: AutocodeConfig): ResolvedHarnessRole {
    return resolveRoleBinding(this.read(), role, config, resolveJobModel)
  }
}

export { defaultHarness, parseHarnessJson, type WorkspaceHarness, type HarnessRole }
