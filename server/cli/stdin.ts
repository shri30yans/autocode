import type { ChildProcessWithoutNullStreams } from 'node:child_process'

export function deliverStdin(
  child: ChildProcessWithoutNullStreams,
  prompt: string,
  onError: (err: Error) => void,
): void {
  const write = () => {
    child.stdin.write(prompt, 'utf8', err => {
      if (err) {
        onError(err)
        return
      }
      child.stdin.end()
    })
  }
  if (child.stdin.writable) write()
  else child.once('spawn', write)
}
