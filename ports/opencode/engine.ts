import { execFile, execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, isAbsolute, join } from 'node:path'
import type { EngineInterface } from 'claude-code'

import { sendToLatest } from '../../core/board/messages'
import { live } from '../../core/live'
import { start } from '../../core/port'
import { boardIdFor } from '../../scripts/ids.mjs'
import { ELEMENTS } from './elements'
import { boardsFolder } from './keys'
import { PORT } from './port.mjs'
import type { Session } from './types'

export type Agent = { id: string; type: string; cwd: string; status: 'running' | 'completed' }

export type Host = {
  send: (sessionID: string, text: string) => Promise<unknown>
  prompt: (text: string) => Promise<unknown>
  toast: (message: string) => void
  open: () => void
  ran: (command: string[]) => void
  focus?: (key: string) => void
  scroll?: (key: string) => void
  changed?: () => void
}

export type Forum = {
  board: string
  live: typeof live
  state: Map<string, unknown>
  agents: Map<string, Agent>
}

type Ran = { exitCode: number; stdout: string; stderr: string }

const ROOT = join(import.meta.dirname, '../..')
const PICTURES = { TERM: 'xterm-kitty', TMUX: undefined } as Record<string, string | undefined>
const BLANK = structuredClone(live)

export const forumFor = (board: string): Forum => ({
  board,
  live: { ...structuredClone(BLANK), board },
  state: new Map(),
  agents: new Map(),
})

export const boardPath = (board: string) => join(boardsFolder(), `${board}.jsonl`)

type Get = (sessionID: string) => Promise<Session>

async function boardBefore(get: Get, { fork }: Session): Promise<string | undefined> {
  if (!fork) return undefined
  const board = boardIdFor('opencode', fork.sessionID)
  if (existsSync(boardPath(board))) return board
  const source = await get(fork.sessionID).catch(() => undefined)
  return source && boardBefore(get, source)
}

export async function boardOf(get: Get, session: Session): Promise<string> {
  const own = boardIdFor('opencode', session.id)
  return existsSync(boardPath(own)) ? own : ((await boardBefore(get, session)) ?? own)
}

export const startWith = (send: Host['send']) =>
  start(PORT, {
    wake: ({ agentId, text }) => send(agentId, text).then(() => true),
    start: async () => null,
  })

let queue: Promise<unknown> = Promise.resolve()
let current: Forum | undefined

export function turn<Value>(forum: Forum, work: () => Promise<Value>): Promise<Value> {
  const next = queue.then(() => {
    if (current !== forum) {
      if (current) current.live = { ...live }
      Object.assign(live, forum.live)
      current = forum
    }
    return work()
  })
  queue = next.catch(() => undefined)
  return next
}

export function writeFile(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  writeFileSync(path, text, { mode: 0o600 })
}

const NO_NODE =
  'No Node.js 22 or newer answered. Put a real node on your PATH, then restart OpenCode.'

const PASSED_ON = new Set(
  [
    'HOME USERPROFILE PATH PATHEXT COMSPEC SYSTEMROOT WINDIR APPDATA LOCALAPPDATA',
    'TMPDIR TEMP TMP LANG LC_ALL LC_CTYPE BROWSER DISPLAY WAYLAND_DISPLAY XAUTHORITY',
    'XDG_RUNTIME_DIR XDG_CURRENT_DESKTOP DBUS_SESSION_BUS_ADDRESS WSL_DISTRO_NAME WSL_INTEROP',
  ]
    .join(' ')
    .split(' '),
)

const cleanEnv = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([name]) => PASSED_ON.has(name.toUpperCase())),
  )

const NODE_WAIT_MS = 5_000

const realNode = (path: string) => {
  const asked =
    'process.versions.bun || Number(process.versions.node.split(".")[0]) < 22 ? "" : process.execPath'
  const { NODE_OPTIONS, BUN_OPTIONS, BUN_INSPECT, ...env } = process.env
  try {
    const answer = execFileSync(path, ['-p', asked], { cwd: ROOT, env, timeout: NODE_WAIT_MS })
    const found = String(answer).trim()
    return isAbsolute(found) ? found : undefined
  } catch {
    return undefined
  }
}

const NODE = (process.env.PATH ?? '')
  .split(delimiter)
  .filter(folder => isAbsolute(folder))
  .flatMap(folder => [join(folder, 'node'), join(folder, 'node.exe')])
  .filter(path => existsSync(path) && statSync(path).isFile())
  .reduce<string | undefined>((found, path) => found ?? realNode(path), undefined)

function run([first = '', ...rest]: string[], stdin = '', board = ''): Promise<Ran> {
  const env = {
    ...cleanEnv(),
    CLAUDE_CODE_SESSION_ID: '',
    OPENCODE_SESSION_ID: board,
    DYSTOPIAN_PORT: PORT.id,
  }
  if (!NODE) return Promise.resolve({ exitCode: 1, stdout: '', stderr: NO_NODE })
  return new Promise(done => {
    const child = execFile(
      first === 'node' ? NODE : first,
      rest,
      { cwd: ROOT, env, maxBuffer: 32_000_000 },
      (error, stdout, stderr) => done({ exitCode: error ? 1 : 0, stdout, stderr }),
    )
    child.stdin?.on('error', () => undefined)
    child.stdin?.end(stdin)
  })
}

export const runScript = (name: string) => run(['node', join(ROOT, 'scripts', `${name}.mjs`)])

export function engineFor(host: Host, forum: Forum): EngineInterface {
  const engine = {
    state: {
      has: (key: string) => forum.state.has(key),
      get: (key: string) => forum.state.get(key),
      set: (key: string, value: unknown) => {
        const isSame = forum.state.get(key) === value
        forum.state.set(key, value)
        if (!isSame) host.changed?.()
      },
    },
    plugin: { root: ROOT },
    clock: { sleep: (ms: number) => new Promise(done => setTimeout(done, ms)) },
    env: {
      get: async (name: string) => {
        if (name === 'HOME') return homedir()
        return name in PICTURES ? PICTURES[name] : process.env[name]
      },
    },
    fs: {
      exists: async (path: string) => existsSync(path),
      read: async (path: string) => readFileSync(path, 'utf8'),
      write: async (path: string, text: string) => writeFile(path, text),
      stat: async (path: string) => statSync(path),
      list: async (path: string) => readdirSync(path).map(name => ({ name })),
      remove: async (path: string) => rmSync(path, { force: true }),
    },
    process: {
      run: async (command: string[], options?: { stdin?: string }) => {
        const ran = await run(command, options?.stdin, forum.board)
        if (ran.exitCode === 0) host.ran(command)
        return ran
      },
    },
    session: {
      id: async () => forum.board,
      send: ({ to, text }: { to: { agentId: string }; text: string }) =>
        sendToLatest(engineFor(host, forum), { to: to.agentId }, async latest => {
          await host.send(latest, text)
          return { isDelivered: true }
        }),
    },
    agent: {
      list: async () => [...forum.agents.values()].map(agent => ({ ...agent, tokenCount: 0 })),
    },
    ui: {
      resolve: () => ELEMENTS,
      toast: (message: string) => host.toast(message),
      open: async () => host.open(),
      focus: async ({ key }: { key: string }) => host.focus?.(key),
      scroll: async ({ to }: { to: { key: string } }) => host.scroll?.(to.key),
    },
    prompt: { submit: ({ text }: { text: string }) => host.prompt(text) },
  }
  return engine as unknown as EngineInterface
}
