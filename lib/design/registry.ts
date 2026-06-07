import type { DesignDefinition } from './types.js'

export const AGENCY_OS_DESIGN: DesignDefinition = {
  id: 'agency-os',
  label: 'Agency OS',
  markers: ['docs/DESIGN.md', 'DESIGN.md'],
  suggest_skills: ['agency-design'],
}

export const REACT_TAILWIND_DESIGN: DesignDefinition = {
  id: 'react-tailwind',
  label: 'React + Tailwind',
  markers: ['tailwind.config.ts', 'tailwind.config.js', 'components.json'],
  suggest_skills: ['agency-design'],
}

export const DESIGN_DEFINITIONS: DesignDefinition[] = [AGENCY_OS_DESIGN, REACT_TAILWIND_DESIGN]
