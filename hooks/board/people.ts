import type { EngineInterface } from 'claude-code'

import type { Portrait } from '../../types'
import { live } from '../live'
import { MAIN } from '../lib/names'
import { readRoles, readUsers, updateFaces, updateOnline } from '../state'
import { boardsFolder, claudeFolder, currentBoard } from './files'
import { runBulletin } from './scripts'

const BEAT_MS = 15_000
const ALIVE = ['running', 'waiting', 'idle']

let beat = { at: 0, names: '' }
let drawn = ''
let isDrawing = false

export async function coordinators($: EngineInterface): Promise<string[]> {
  const { main } = await readUsers($)
  const roles = await readRoles($)
  if (main) return [MAIN, main]
  const named = live.members.map(({ name }) => name)
  return [MAIN, ...named.filter(name => roles[name.toLowerCase()] === 'coordinator')]
}

export async function showPresence($: EngineInterface): Promise<void> {
  if (!live.board || live.size <= 0) return
  const users = await readUsers($)
  const alive = (await $.agent.list())
    .filter(agent => ALIVE.includes(agent.status))
    .flatMap(agent => users[agent.id] ?? [])
  const here = [...new Set([...(await coordinators($)), ...alive])].sort()
  const names = here.join('\n')
  if (names === beat.names && Date.now() - beat.at < BEAT_MS) return
  if (names !== beat.names) await updateOnline($, () => here)
  beat = { at: Date.now(), names }
  const path = `${await boardsFolder($)}/presence/${live.board}/${await $.session.id()}.json`
  await $.fs.write(path, JSON.stringify({ at: beat.at, names: here }))
}

export async function drawFaces($: EngineInterface): Promise<void> {
  if (isDrawing || live.size === -1) return
  isDrawing = true
  try {
    const teams = `${await claudeFolder($)}/forum-teams`
    const saved = (await $.fs.exists(teams)) ? (await $.fs.stat(teams)).mtimeMs : 0
    const person = `${await boardsFolder($)}/person.json`
    const changed = (await $.fs.exists(person)) ? (await $.fs.stat(person)).mtimeMs : 0
    const wanted = `${live.board} ${saved} ${changed} ${live.people}`
    if (wanted === drawn) return
    drawn = wanted
    const args = ['faces', '--session', await currentBoard($)]
    const { exitCode, stdout } = await runBulletin($, args)
    if (exitCode !== 0) return
    const next = JSON.parse(stdout) as Record<string, Portrait>
    live.left = new Set(Object.keys(next).filter(name => next[name]?.left))
    await updateFaces($, () => next)
  } finally {
    isDrawing = false
  }
}
