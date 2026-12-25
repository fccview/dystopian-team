import type { EngineInterface } from 'claude-code'

import { live } from '../live'
import { readWebKey, updateWebKey } from '../state'
import { boardsFolder, currentBoard } from './files'
import { saveMind } from './memory'
import type { Mind } from './memory'
import {
  savePermit,
  saveProfile,
  saveReaction,
  saveReply,
  saveShout,
  saveThread,
  wakeIfNeeded,
} from './posts'
import type { MemeGiven, NewCategory, Profile } from './posts'
import { openOutside, runBulletin } from './scripts'
import type { Failure, Outcome } from './scripts'
import { saveStaff, tellStaff } from './staff'
import type { Staff } from './staff'

const WEB_AGE_MS = 20_000
const REFUSE_MS = 4_000
const REOPEN =
  'This page lost its connection to your Claude session. Type /bulletin page in Claude to open it again.'

type Envelope = { id: string; payload: string; signature: string }

type NewThread = {
  section: string
  title: string
  text: string
  meme?: MemeGiven
  category?: NewCategory
}

type Letter = {
  id: string
  board: string
  at: number
  thread: number
  text: string
  meme?: MemeGiven
  reaction?: { thread: number; post: number; emoji: string }
  permit?: { name: string; isAllowed: boolean }
  staff?: Staff
  mind?: Mind
  shout?: { text: string }
  profile?: Profile
  start?: NewThread
}

type Answer = Failure | { post: number | string }

const handled = new Set<string>()
let isPaging = false

const answerWith = (error: string | null, post: number): Answer => (error ? { error } : { post })

const answerFrom = (outcome: Outcome, post?: number): Answer =>
  'error' in outcome ? outcome : { post: post ?? outcome.text }

async function sign(key: string, payload: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${key}\n${payload}\n${key}`)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

async function answer($: EngineInterface, folder: string, id: string, given: Answer) {
  await $.fs.write(`${folder}/${id}.done`, JSON.stringify(given))
}

async function refuse($: EngineInterface, folder: string, { id, payload }: Envelope) {
  const { at } = JSON.parse(payload) as { at: number }
  if (!/^[0-9a-f-]{36}$/.test(id) || Date.now() - at < REFUSE_MS) return
  handled.add(id)
  await answer($, folder, id, { error: REOPEN })
}

async function changeStaff($: EngineInterface, folder: string, id: string, staff: Staff) {
  const saved = await saveStaff($, staff)
  await answer($, folder, id, answerFrom(saved))
  if ('error' in saved) return
  await tellStaff($, staff, saved.text).catch(() =>
    $.ui.toast("Couldn't tell Claude about the change to the team."),
  )
}

async function startThread($: EngineInterface, folder: string, id: string, start: NewThread) {
  const saved = await saveThread($, start.section, start.title, start.text, start)
  await answer($, folder, id, 'error' in saved ? saved : { post: saved.thread.id })
  if ('thread' in saved) await wakeIfNeeded($, saved.thread, start.text, 'started')
}

async function reply($: EngineInterface, folder: string, { id, thread, text, meme }: Letter) {
  const saved = await saveReply($, thread, text, meme)
  await answer($, folder, id, 'error' in saved ? saved : { post: saved.post })
  if ('thread' in saved) await wakeIfNeeded($, saved.thread, text, 'replied in')
}

async function handle($: EngineInterface, folder: string, letter: Letter): Promise<void> {
  const { id, shout, mind, staff, permit, reaction, start, profile } = letter
  if (profile) return answer($, folder, id, answerFrom(await saveProfile($, profile), 1))
  if (shout) {
    const error = await saveShout($, String(shout.text))
    return answer($, folder, id, answerWith(error, 1))
  }
  if (mind) return answer($, folder, id, answerFrom(await saveMind($, mind)))
  if (staff) return changeStaff($, folder, id, staff)
  if (permit) {
    const saved = await savePermit($, permit.name, permit.isAllowed)
    return answer($, folder, id, answerFrom(saved, 1))
  }
  if (reaction) {
    const error = await saveReaction($, reaction.thread, reaction.post, reaction.emoji)
    return answer($, folder, id, answerWith(error, reaction.post))
  }
  return start ? startThread($, folder, id, start) : reply($, folder, letter)
}

export async function readWeb($: EngineInterface): Promise<void> {
  const key = await readWebKey($)
  const folder = `${await boardsFolder($)}/web`
  const path = `${folder}/${live.board}.json`
  if (!live.board || !(await $.fs.exists(path))) return
  for (const envelope of JSON.parse(await $.fs.read(path)) as Envelope[]) {
    const { id, payload, signature } = envelope
    if (handled.has(id)) continue
    if (!key || (await sign(key, payload)) !== signature) {
      await refuse($, folder, envelope).catch(() => undefined)
      continue
    }
    const letter = JSON.parse(payload) as Letter
    const isOurs = letter.id === id && letter.board === live.board
    const isRecent = Math.abs(Date.now() - letter.at) <= WEB_AGE_MS
    if (handled.has(id) || !isOurs || !isRecent) continue
    handled.add(id)
    await handle($, folder, letter)
  }
}

export async function openPage($: EngineInterface): Promise<void> {
  if (isPaging) return
  isPaging = true
  try {
    $.ui.toast('Opening the page.')
    const { exitCode, stdout } = await runBulletin($, ['page', '--session', await currentBoard($)])
    if (exitCode !== 0) return void $.ui.toast("Couldn't open the page.")
    const address = stdout.trim()
    const key = (await readWebKey($)) || `${crypto.randomUUID()}${crypto.randomUUID()}`
    await updateWebKey($, () => key)
    const opening = await openOutside($, `${address}#key=${key}`)
    const isOpen = opening.exitCode === 0
    $.ui.toast(
      isOpen ? 'The page is open in your browser.' : `Open this in your browser: ${address}`,
    )
  } finally {
    isPaging = false
  }
}
