import type { EngineInterface } from 'claude-code'

import type { Thread } from '../../types'
import { openQuestions } from '../../scripts/questions.mjs'
import { live } from '../live'
import { keptIn, momentsOf } from '../lib/moments'
import { PANE } from '../lib/names'
import { build, categoriesOf, membersOf, parse, shoutsOf } from '../lib/threads'
import { updateCategories, updateOpened, updateRoles, updateShouts, updateThreads } from '../state'
import { boardPath, boardsFolder } from './files'
import { runBulletin } from './scripts'

let isReading = false

function tellQuestions($: EngineInterface, threads: Thread[], isFirst: boolean): void {
  const open = openQuestions(threads)
  const fresh = open.filter(({ post }) => !live.asked.has(post.key ?? post.at))
  live.asked = new Set(open.map(({ post }) => post.key ?? post.at))
  if (isFirst) return
  for (const { post } of fresh) $.ui.toast(`${post.from} has a question for you. Open /bulletin.`)
}

export async function join($: EngineInterface): Promise<void> {
  const session = await $.session.id()
  const { exitCode, stdout } = await runBulletin($, ['board', '--session', session])
  live.board = exitCode === 0 ? stdout.trim() : session
}

export async function refresh($: EngineInterface): Promise<void> {
  if (isReading) return
  isReading = true
  try {
    const path = await boardPath($)
    if (!(await $.fs.exists(path))) return
    const stat = await $.fs.stat(path)
    if (stat.size === live.size) return
    const isFirst = live.size === -1
    const events = (await $.fs.read(path)).split('\n').filter(Boolean).flatMap(parse)
    const next = build(events)
    live.size = stat.size
    live.moments = momentsOf(events)
    await updateShouts($, () => shoutsOf(events))
    live.kept = keptIn(events)
    live.members = membersOf(events)
    const named = live.members.map(({ name, role }) => [name, role]).sort()
    const genders = events.flatMap(({ from, gender }) => (gender ? [[from, gender]] : []))
    live.people = JSON.stringify([named, genders])
    const roles = live.members.flatMap(({ name, role }) =>
      role ? [[name.toLowerCase(), role]] : [],
    )
    await updateRoles($, () => Object.fromEntries(roles))
    await updateCategories($, () => categoriesOf(events))
    await updateThreads($, () => next)
    tellQuestions($, next, isFirst)
    if (isFirst && next.length > 0) void $.ui.open({ id: PANE, title: PANE })
  } finally {
    isReading = false
  }
}

export async function reload($: EngineInterface): Promise<void> {
  live.size = -1
  await refresh($)
}

export async function clear($: EngineInterface): Promise<string> {
  const path = await boardPath($)
  if (!(await $.fs.exists(path))) return 'The bulletin is already empty.'
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const copy = `${await boardsFolder($)}/archive/${live.board}-${stamp}.jsonl`
  await $.fs.write(copy, await $.fs.read(path))
  await $.fs.write(path, '')
  await reload($)
  await updateOpened($, () => null)
  return `Bulletin cleared. The old threads are kept in ${copy}`
}
