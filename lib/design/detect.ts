import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DESIGN_DEFINITIONS } from './registry.js'
import type { DesignDefinition, DesignId } from './types.js'

export function detectDesignPacks(workspace: string): DesignDefinition[] {
  const active: DesignDefinition[] = []
  for (const def of DESIGN_DEFINITIONS) {
    if (def.markers.some(m => existsSync(join(workspace, m)))) {
      active.push(def)
    }
  }
  return active
}

export function detectDesignIds(workspace: string): DesignId[] {
  return detectDesignPacks(workspace).map(d => d.id)
}
