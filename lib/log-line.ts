import type { LogLine } from './types.js'

export function parseLogLine(raw: { stream: string; line: string }): LogLine {
  if (raw.stream !== 'stdout' && raw.stream !== 'stderr') {
    throw new Error(`invalid log stream: ${raw.stream}`)
  }
  return { stream: raw.stream, line: raw.line }
}

export function parseLogLines(raw: { stream: string; line: string }[]): LogLine[] {
  return raw.map(parseLogLine)
}
