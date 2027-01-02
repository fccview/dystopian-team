import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'

import { folderFor, portIn } from './port.mjs'

const FOLDER = join(folderFor(portIn(process.env)), 'bulletins')
const PATH = join(FOLDER, 'phone.json')
const OUTSIDE = /^(?:en|eth|wl|wi-?fi|ethernet)/i
const HOME = /^(?:192\.168|10|172\.(?:1[6-9]|2\d|3[01]))\./

export const newToken = () => randomBytes(16).toString('base64url')

export function readPhone() {
  try {
    const { port, run, boards } = JSON.parse(readFileSync(PATH, 'utf8'))
    return { port, run, boards: boards ?? {} }
  } catch {
    return { boards: {} }
  }
}

export function savePhone(phone) {
  if (!Object.keys(phone.boards).length) return rmSync(PATH, { force: true })
  mkdirSync(FOLDER, { recursive: true, mode: 0o700 })
  writeFileSync(`${PATH}.${process.pid}`, JSON.stringify(phone), { mode: 0o600 })
  renameSync(`${PATH}.${process.pid}`, PATH)
}

const digest = text => createHash('sha256').update(String(text)).digest()
const isSame = (one, two) => timingSafeEqual(digest(one), digest(two))

export const boardFor = token =>
  Object.entries(readPhone().boards).find(([, kept]) => isSame(kept, token))?.[0]

export const cookieFor = (board, token) => `bulletin-${board}=${token}`

export function boardsIn(cookies = '') {
  const given = new Set(cookies.split(';').map(one => one.trim()))
  return Object.entries(readPhone().boards)
    .filter(([board, token]) => [...given].some(one => isSame(one, cookieFor(board, token))))
    .map(([board]) => board)
}

export function addressHere() {
  const score = ({ name, address }) => (OUTSIDE.test(name) ? 2 : 0) + (HOME.test(address) ? 1 : 0)
  return Object.entries(networkInterfaces())
    .flatMap(([name, all]) => all.map(one => ({ ...one, name })))
    .filter(one => one.family === 'IPv4' && !one.internal && !one.address.startsWith('169.254.'))
    .sort((one, two) => score(two) - score(one))[0]?.address
}
