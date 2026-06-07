import type { WorkflowMode } from '../workflow-modes.js'

export const DESIGN_IDS = ['agency-os', 'react-tailwind'] as const
export type DesignId = (typeof DESIGN_IDS)[number]

/** Design pack — prompt markdown under templates/design/{id}/ */
export interface DesignDefinition {
  id: DesignId
  label: string
  /** Path relative to workspace root; any match activates this pack. */
  markers: string[]
  suggest_skills: string[]
}

export const DESIGN_GUIDED_MODES = [
  'implement_clean',
  'write_tests',
  'adversarial_qa',
] as const satisfies readonly WorkflowMode[]

export type DesignGuidedMode = (typeof DESIGN_GUIDED_MODES)[number]

export function isDesignGuidedMode(mode: WorkflowMode): mode is DesignGuidedMode {
  return (DESIGN_GUIDED_MODES as readonly WorkflowMode[]).includes(mode)
}
