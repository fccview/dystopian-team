import { atom, read, update } from 'claude-code'
import type { EngineInterface, PluginState } from 'claude-code'

type State = PluginState['dystopian-team']
type Value<Key extends keyof State> = State[Key] extends { shape: string; value: infer Inner }
  ? Inner
  : State[Key]
type Change<Key extends keyof State> = (now: Value<Key>) => Value<Key>

const threads = atom({ plugin: 'dystopian-team', key: 'threads' } as const, [], {
  shape: 'threads-1',
})
const section = atom({ plugin: 'dystopian-team', key: 'section' } as const, null)
const isWhole = atom({ plugin: 'dystopian-team', key: 'isWhole' } as const, false)
const categories = atom({ plugin: 'dystopian-team', key: 'categories' } as const, [], {
  shape: 'categories-1',
})
const order = atom({ plugin: 'dystopian-team', key: 'order' } as const, 'latest')
const writing = atom({ plugin: 'dystopian-team', key: 'writing' } as const, null, {
  shape: 'writing-1',
})
const roles = atom({ plugin: 'dystopian-team', key: 'roles' } as const, {}, { shape: 'roles-1' })
const tagging = atom({ plugin: 'dystopian-team', key: 'tagging' } as const, null, {
  shape: 'tagging-1',
})
const faces = atom({ plugin: 'dystopian-team', key: 'faces' } as const, {}, { shape: 'faces-3' })
const online = atom({ plugin: 'dystopian-team', key: 'online' } as const, [], { shape: 'online-1' })
const told = atom({ plugin: 'dystopian-team', key: 'told' } as const, {}, { shape: 'told-1' })
const sent = atom({ plugin: 'dystopian-team', key: 'sent' } as const, 0)
const picking = atom({ plugin: 'dystopian-team', key: 'picking' } as const, null)
const query = atom({ plugin: 'dystopian-team', key: 'query' } as const, '')
const opened = atom({ plugin: 'dystopian-team', key: 'opened' } as const, null)
const readCounts = atom({ plugin: 'dystopian-team', key: 'read' } as const, {}, { shape: 'read-1' })
const typed = atom({ plugin: 'dystopian-team', key: 'typed' } as const, [], { shape: 'typed-1' })
const users = atom({ plugin: 'dystopian-team', key: 'users' } as const, {}, { shape: 'users-1' })
const shouts = atom({ plugin: 'dystopian-team', key: 'shouts' } as const, [], { shape: 'shouts-1' })
const isShoutOpen = atom({ plugin: 'dystopian-team', key: 'isShoutOpen' } as const, true)
const shouting = atom({ plugin: 'dystopian-team', key: 'shouting' } as const, null, {
  shape: 'shouting-1',
})
const minding = atom(
  { plugin: 'dystopian-team', key: 'minding' } as const,
  {},
  { shape: 'minding-1' },
)
const webKey = atom({ plugin: 'dystopian-team', key: 'webKey' } as const, '')
const limits = atom({ plugin: 'dystopian-team', key: 'limits' } as const, [], { shape: 'limits-1' })

export function readThreads($: EngineInterface) {
  return read($, threads)
}

export function updateThreads($: EngineInterface, change: Change<'threads'>) {
  return update($, threads, change)
}

export function readSection($: EngineInterface) {
  return read($, section)
}

export function updateSection($: EngineInterface, change: Change<'section'>) {
  return update($, section, change)
}

export function readIsWhole($: EngineInterface) {
  return read($, isWhole)
}

export function updateIsWhole($: EngineInterface, change: Change<'isWhole'>) {
  return update($, isWhole, change)
}

export function readCategories($: EngineInterface) {
  return read($, categories)
}

export function updateCategories($: EngineInterface, change: Change<'categories'>) {
  return update($, categories, change)
}

export function readOrder($: EngineInterface) {
  return read($, order)
}

export function updateOrder($: EngineInterface, change: Change<'order'>) {
  return update($, order, change)
}

export function readWriting($: EngineInterface) {
  return read($, writing)
}

export function updateWriting($: EngineInterface, change: Change<'writing'>) {
  return update($, writing, change)
}

export function readRoles($: EngineInterface) {
  return read($, roles)
}

export function updateRoles($: EngineInterface, change: Change<'roles'>) {
  return update($, roles, change)
}

export function readTagging($: EngineInterface) {
  return read($, tagging)
}

export function updateTagging($: EngineInterface, change: Change<'tagging'>) {
  return update($, tagging, change)
}

export function readFaces($: EngineInterface) {
  return read($, faces)
}

export function updateFaces($: EngineInterface, change: Change<'faces'>) {
  return update($, faces, change)
}

export function readOnline($: EngineInterface) {
  return read($, online)
}

export function updateOnline($: EngineInterface, change: Change<'online'>) {
  return update($, online, change)
}

export function readTold($: EngineInterface) {
  return read($, told)
}

export function updateTold($: EngineInterface, change: Change<'told'>) {
  return update($, told, change)
}

export function readSent($: EngineInterface) {
  return read($, sent)
}

export function updateSent($: EngineInterface, change: Change<'sent'>) {
  return update($, sent, change)
}

export function readPicking($: EngineInterface) {
  return read($, picking)
}

export function updatePicking($: EngineInterface, change: Change<'picking'>) {
  return update($, picking, change)
}

export function readQuery($: EngineInterface) {
  return read($, query)
}

export function updateQuery($: EngineInterface, change: Change<'query'>) {
  return update($, query, change)
}

export function readOpened($: EngineInterface) {
  return read($, opened)
}

export function updateOpened($: EngineInterface, change: Change<'opened'>) {
  return update($, opened, change)
}

export function readReadCounts($: EngineInterface) {
  return read($, readCounts)
}

export function updateReadCounts($: EngineInterface, change: Change<'read'>) {
  return update($, readCounts, change)
}

export function readTyped($: EngineInterface) {
  return read($, typed)
}

export function updateTyped($: EngineInterface, change: Change<'typed'>) {
  return update($, typed, change)
}

export function readUsers($: EngineInterface) {
  return read($, users)
}

export function updateUsers($: EngineInterface, change: Change<'users'>) {
  return update($, users, change)
}

export function readShouts($: EngineInterface) {
  return read($, shouts)
}

export function updateShouts($: EngineInterface, change: Change<'shouts'>) {
  return update($, shouts, change)
}

export function readIsShoutOpen($: EngineInterface) {
  return read($, isShoutOpen)
}

export function updateIsShoutOpen($: EngineInterface, change: Change<'isShoutOpen'>) {
  return update($, isShoutOpen, change)
}

export function readShouting($: EngineInterface) {
  return read($, shouting)
}

export function updateShouting($: EngineInterface, change: Change<'shouting'>) {
  return update($, shouting, change)
}

export function readMinding($: EngineInterface) {
  return read($, minding)
}

export function updateMinding($: EngineInterface, change: Change<'minding'>) {
  return update($, minding, change)
}

export function readWebKey($: EngineInterface) {
  return read($, webKey)
}

export function updateWebKey($: EngineInterface, change: Change<'webKey'>) {
  return update($, webKey, change)
}

export function readLimits($: EngineInterface) {
  return read($, limits)
}

export function updateLimits($: EngineInterface, change: Change<'limits'>) {
  return update($, limits, change)
}
