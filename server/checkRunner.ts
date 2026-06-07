import { spawn } from 'node:child_process'

export interface CheckRunResult {
  exitCode: number
  output: string
}

export async function runCheckCommands(
  cwd: string,
  commands: string[],
  signal: AbortSignal,
): Promise<CheckRunResult> {
  const chunks: string[] = []
  for (const command of commands) {
    if (signal.aborted) {
      return { exitCode: 1, output: chunks.join('\n') + '\nAborted' }
    }
    const result = await runOne(cwd, command, signal)
    chunks.push(`$ ${command}`, result.output)
    if (result.exitCode !== 0) {
      return { exitCode: result.exitCode, output: chunks.join('\n') }
    }
  }
  return { exitCode: 0, output: chunks.join('\n') }
}

function runOne(cwd: string, command: string, signal: AbortSignal): Promise<CheckRunResult> {
  return new Promise(resolve => {
    const child = spawn(command, {
      cwd,
      shell: true,
      env: process.env,
      windowsHide: true,
    })
    const lines: string[] = []
    const onAbort = () => {
      child.kill()
    }
    signal.addEventListener('abort', onAbort)
    child.stdout.on('data', (buf: Buffer) => lines.push(buf.toString()))
    child.stderr.on('data', (buf: Buffer) => lines.push(buf.toString()))
    child.on('error', err => {
      signal.removeEventListener('abort', onAbort)
      resolve({ exitCode: 1, output: err.message })
    })
    child.on('close', code => {
      signal.removeEventListener('abort', onAbort)
      resolve({ exitCode: code ?? 1, output: lines.join('') })
    })
  })
}
