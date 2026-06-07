import type { LanguageDefinition } from './types.js'

export const GO_LANGUAGE: LanguageDefinition = {
  id: 'go',
  label: 'Go',
  markers: ['go.mod'],
  commands: {
    test: 'cd {root} && go test ./...',
    lint: 'cd {root} && golangci-lint run ./...',
  },
}

export const TYPESCRIPT_LANGUAGE: LanguageDefinition = {
  id: 'typescript',
  label: 'TypeScript',
  markers: ['package.json', 'tsconfig.json'],
  commands: {
    test: 'cd {root} && npm test',
    typecheck: 'cd {root} && npm run typecheck',
    lint: 'cd {root} && npm run lint',
  },
}

export const LANGUAGE_DEFINITIONS: LanguageDefinition[] = [GO_LANGUAGE, TYPESCRIPT_LANGUAGE]

export function languageDefinition(id: string): LanguageDefinition {
  const def = LANGUAGE_DEFINITIONS.find(d => d.id === id)
  if (!def) throw new Error(`Unknown language: ${id}`)
  return def
}
