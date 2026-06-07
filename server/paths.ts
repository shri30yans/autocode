import { existsSync } from 'node:fs'
import { join } from 'node:path'

export function resolveUiRoot(fromDir: string): string {
  const direct = join(fromDir, '..')
  if (existsSync(join(direct, 'config.example.json'))) return direct
  const nested = join(fromDir, '..', '..')
  if (existsSync(join(nested, 'config.example.json'))) return nested
  throw new Error('Could not locate autocode config.example.json')
}
