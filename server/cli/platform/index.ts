import { posixCli } from './posix.js'
import type { PlatformCli } from './types.js'
import { windowsCli } from './windows.js'

export function createPlatformCli(): PlatformCli {
  if (process.platform === 'win32') return windowsCli
  return posixCli
}

export type { PlatformCli, PlatformCliId } from './types.js'
export { parseNpmCmdShim, windowsCli } from './windows.js'
export { posixCli } from './posix.js'
