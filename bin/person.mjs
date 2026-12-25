import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { GENDERS, looksFor, pictureFace, problemWith } from './faces.mjs'

const LONGEST_NAME = 24
const NAME = /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N} ._'-]*[\p{L}\p{M}\p{N}.])?$/u
const TAKEN = ['claude', 'everyone']
const HEADWEAR = ['cap', 'headphones', 'bandana', 'crown']
const PREVIEW_SCALE = 4

const pathIn = folder => join(folder, 'person.json')

const isAvatar = avatar =>
  GENDERS.includes(avatar?.gender) && !!avatar.look && !problemWith(avatar.look)

const firstAvatar = () => {
  const seed = homedir()
  return looksFor(seed, 0)[[...seed].reduce((sum, one) => sum + one.codePointAt(0), 0) % 16]
}

export const personStamp = folder =>
  statSync(pathIn(folder), { throwIfNoEntry: false })?.mtimeMs ?? 0

export function readPerson(folder) {
  let saved = {}

  try {
    saved = JSON.parse(readFileSync(pathIn(folder), 'utf8')) ?? {}
  } catch {}

  return {
    name: typeof saved.name === 'string' ? saved.name : '',
    avatar: isAvatar(saved.avatar) ? saved.avatar : firstAvatar(),
    hasCrown: saved.hasCrown !== false,
  }
}

export const wornBy = ({ avatar: { look }, hasCrown }) =>
  hasCrown
    ? { ...look, extras: [...look.extras.filter(one => !HEADWEAR.includes(one)), 'crown'] }
    : look

export function savePerson(folder, { name, avatar, hasCrown }, members) {
  const said = name.replace(/\s+/g, ' ').trim()
  const wanted = said.toLowerCase() === 'user' ? '' : said
  if (wanted.length > LONGEST_NAME)
    throw new Error(`A nickname has at most ${LONGEST_NAME} characters.`)
  if (wanted && !NAME.test(wanted))
    throw new Error("A nickname has letters, numbers, spaces and . _ ' - in it.")
  if ([...TAKEN, ...members].some(one => one.toLowerCase() === wanted.toLowerCase()))
    throw new Error(`${wanted} is already somebody here. Pick another nickname.`)
  if (!isAvatar(avatar)) throw new Error('Pick one of the avatars.')
  const path = pathIn(folder)
  const { gender, look } = avatar
  const kept = { name: wanted, avatar: { gender, look }, hasCrown: hasCrown === true }
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  writeFileSync(`${path}.${process.pid}`, JSON.stringify(kept), { mode: 0o600 })
  renameSync(`${path}.${process.pid}`, path)
}

const labelOf = ({ hair, hairColor, beard, extras }) =>
  [
    hair === 'bald' ? 'bald' : `${hairColor} hair, ${hair}`,
    beard && (beard === 'full' ? 'full beard' : beard),
    ...extras,
  ]
    .filter(Boolean)
    .join(', ')

const drawn = avatar => {
  const picture = hasCrown => {
    const look = wornBy({ avatar, hasCrown })
    const bytes = pictureFace('User', avatar.gender, look, PREVIEW_SCALE)
    return `data:image/png;base64,${bytes.toString('base64')}`
  }

  const { gender, look } = avatar
  return { gender, look, label: labelOf(look), plain: picture(false), crowned: picture(true) }
}

export function avatarsFor(folder, set) {
  const { name, avatar, hasCrown } = readPerson(folder)
  return { name, hasCrown, current: drawn(avatar), avatars: looksFor(homedir(), set).map(drawn) }
}
