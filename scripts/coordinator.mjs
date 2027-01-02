import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { folderFor } from './port.mjs'

const MOST = 6_000

const markOf = text => createHash('sha256').update(text).digest('hex').slice(0, 16)

const usualIn = port =>
  (port.coordinator ?? readFileSync(join(import.meta.dirname, 'coordinator.md'), 'utf8')).trim()

const folderOf = port => join(folderFor(port), 'forum-teams', '.settings')
const pathOf = port => join(folderOf(port), 'coordinator.json')

const saved = port => {
  try {
    const { text, usual } = JSON.parse(readFileSync(pathOf(port), 'utf8'))
    return typeof text === 'string' && text.trim() ? { text, usual: usual ?? {} } : null
  } catch {
    return null
  }
}

export function coordinatorFor(port) {
  const usual = usualIn(port)
  const own = saved(port)
  const known = own?.usual[port.id]
  return {
    text: own?.text ?? usual,
    usual,
    isOwn: !!own,
    hasNewUsual: !!known && known !== markOf(usual),
  }
}

export function saveCoordinator(port, given) {
  const text = String(given ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
  if (text.length > MOST) throw new Error(`Keep it under ${MOST} characters.`)
  const usual = usualIn(port)
  const path = pathOf(port)
  if (!text || text === usual) return rmSync(path, { force: true })
  const kept = { text, usual: { ...saved(port)?.usual, [port.id]: markOf(usual) } }
  mkdirSync(folderOf(port), { recursive: true, mode: 0o700 })
  writeFileSync(`${path}.${process.pid}`, JSON.stringify(kept), { mode: 0o600 })
  renameSync(`${path}.${process.pid}`, path)
}
