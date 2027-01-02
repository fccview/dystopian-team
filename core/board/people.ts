import type { AgentInfo, EngineInterface } from 'claude-code'

import type { Portrait } from '../../types'
import { live } from '../live'
import { same } from '../lib/names'
import { port } from '../port'
import { readRoles, readUsers, updateFaces, updateOnline } from '../state'
import { boardsFolder, dataFolder, currentBoard } from './files'
import { runBulletin } from './scripts'

const BEAT_MS = 15_000
const ALIVE = ['running', 'waiting', 'idle']

let isDrawing = false

export async function coordinators($: EngineInterface): Promise<string[]> {
  const { main } = await readUsers($)
  const roles = await readRoles($)
  if (main) return [port.name, main]
  const named = live.members.map(({ name }) => name)
  return [port.name, ...named.filter(name => roles[name.toLowerCase()] === 'coordinator')]
}

export async function isInCharge(
  $: EngineInterface,
  agentId: string | undefined,
  command: string,
): Promise<boolean> {
  if (/\s--key\b/.test(command)) return false
  if (!agentId) return true
  const name = (await readUsers($))[agentId]
  return !!name && (await coordinators($)).some(one => same(one, name))
}

export async function namesHere(
  $: EngineInterface,
  agents: readonly Pick<AgentInfo, 'id' | 'status'>[],
): Promise<string[]> {
  const users = await readUsers($)
  const alive = agents
    .filter(agent => ALIVE.includes(agent.status))
    .flatMap(agent => users[agent.id] ?? [])
  return [...new Set([...(await coordinators($)), ...alive])].sort()
}

export async function showPresence(
  $: EngineInterface,
  agents: readonly AgentInfo[],
): Promise<void> {
  if (!live.board || live.size <= 0) return
  const here = await namesHere($, agents)
  const names = here.join('\n')
  if (names === live.beat.names && Date.now() - live.beat.at < BEAT_MS) return
  if (names !== live.beat.names) await updateOnline($, () => here)
  const beat = { at: Date.now(), names }
  live.beat = beat
  const path = `${await boardsFolder($)}/presence/${live.board}/${await $.session.id()}.json`
  await $.fs.write(path, JSON.stringify({ at: beat.at, names: here }))
}

export async function drawFaces($: EngineInterface): Promise<void> {
  if (isDrawing || live.size === -1) return
  isDrawing = true
  try {
    const teams = `${await dataFolder($)}/forum-teams`
    const saved = (await $.fs.exists(teams)) ? (await $.fs.stat(teams)).mtimeMs : 0
    const person = `${await boardsFolder($)}/person.json`
    const changed = (await $.fs.exists(person)) ? (await $.fs.stat(person)).mtimeMs : 0
    const wanted = `${live.board} ${saved} ${changed} ${live.people}`
    if (wanted === live.drawn) return
    live.drawn = wanted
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
