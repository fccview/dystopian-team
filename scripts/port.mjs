import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { PORT as claude } from '../ports/claude/port.mjs'
import { PORT as opencode } from '../ports/opencode/port.mjs'

export const KNOWN = [claude, opencode]

const START_BYTES = 128
const PORT_LINE = /^\{"type":"port","port":"([^"]*)"\}$/

export const portFor = id => KNOWN.find(one => one.id === id)

const portCalled = id => portFor(id) ?? claude

export const cacheChoices = KNOWN.flatMap(({ agentCache }) => agentCache)

export const filesOfPorts = KNOWN.map(({ id }) =>
  join(import.meta.dirname, '..', 'ports', id, 'port.mjs'),
)

export const namesOfPorts = () => KNOWN.map(one => one.name.toLowerCase())

export const sessionIn = env => KNOWN.map(one => one.sessionIn(env)).find(Boolean) ?? ''

export const portIn = env =>
  portFor(env.DYSTOPIAN_PORT) ?? KNOWN.find(one => one.sessionIn(env)) ?? claude

export const folderFor = port => join(homedir(), `.${port.id}`)

export const folderIn = env => folderFor(portIn(env))

const startOf = path => {
  if (!existsSync(path)) return ''
  const file = openSync(path, 'r')
  try {
    const bytes = Buffer.alloc(START_BYTES)
    return bytes.toString('utf8', 0, readSync(file, bytes))
  } finally {
    closeSync(file)
  }
}

export const portOfBoard = (path, env) => {
  const [first] = startOf(path).split('\n', 1)
  const id = PORT_LINE.exec(first)?.[1]
  return id ? portCalled(id) : portIn(env)
}

export const openingFor = (port, path) =>
  port === claude || statSync(path, { throwIfNoEntry: false })?.size
    ? ''
    : `${JSON.stringify({ type: 'port', port: port.id })}\n`
