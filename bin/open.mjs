import { spawnSync } from 'node:child_process'

const target = process.argv[2] ?? ''
const WAYS = {
  darwin: [['open']],
  win32: [['rundll32', 'url.dll,FileProtocolHandler']],
}
const isOpen = (WAYS[process.platform] ?? [['xdg-open'], ['wslview'], ['gio', 'open']]).some(
  ([command, ...args]) =>
    spawnSync(command, [...args, target], { stdio: 'ignore', timeout: 10_000 }).status === 0,
)
process.exit(target && isOpen ? 0 : 1)
