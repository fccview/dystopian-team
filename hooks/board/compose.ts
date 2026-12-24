import type { EngineInterface } from 'claude-code'

import type { Writing } from '../../types'
import { live } from '../live'
import { PANE } from '../lib/names'
import {
  readShouting,
  readShouts,
  readWriting,
  updateShouting,
  updateTagging,
  updateWriting,
} from '../state'

const FILL_MS = 60

export const shoutKey = (count: number, round = 0) => `shout-new-${count}-${round}`
export const writeKey = (round = 0) => (round === 0 ? 'write-text' : `write-text-${round}`)

export async function closeTags($: EngineInterface): Promise<void> {
  await updateTagging($, () => null)
}

async function showComposer($: EngineInterface, next: Writing | null): Promise<void> {
  live.draft = ''
  await closeTags($)
  await updateWriting($, () => next)
}

export async function closeComposer($: EngineInterface): Promise<void> {
  await showComposer($, null)
}

export async function openComposer($: EngineInterface, next: Writing): Promise<void> {
  await showComposer($, next)
  const key = next.id === undefined && !next.title ? 'write-title' : writeKey()
  void $.ui.focus({ requestId: PANE, key }).catch(() => undefined)
}

export async function changeComposer($: EngineInterface, next: Partial<Writing>): Promise<void> {
  const text = live.draft
  await closeTags($)
  await updateWriting(
    $,
    now => now && { ...now, draft: text, round: (now.round ?? 0) + 1, ...next },
  )
}

export async function removeMeme($: EngineInterface): Promise<void> {
  const text = live.draft
  await updateWriting($, now => {
    if (!now) return now
    const { meme: _, ...rest } = now
    return { ...rest, draft: text, round: (now.round ?? 0) + 1 }
  })
}

export async function resetShout($: EngineInterface, draft: string): Promise<void> {
  await closeTags($)
  await updateShouting($, now => ({ draft, round: (now?.round ?? 0) + 1, isFilling: false }))
}

async function fillShout($: EngineInterface, draft: string): Promise<void> {
  const round = ((await readShouting($))?.round ?? 0) + 1
  await updateShouting($, () => ({ draft, round, isFilling: true }))
  await $.clock.sleep(FILL_MS)
  await updateShouting($, () => ({ draft, round, isFilling: false }))
  const key = shoutKey((await readShouts($)).length, round)
  await $.ui.focus({ requestId: PANE, key })
}

async function fillMessage($: EngineInterface, draft: string): Promise<void> {
  const round = ((await readWriting($))?.round ?? 0) + 1
  await updateWriting($, now => now && { ...now, draft, round, isFilling: true })
  await $.clock.sleep(FILL_MS)
  await updateWriting($, now => now && { ...now, isFilling: false })
  await $.ui.focus({ requestId: PANE, key: writeKey(round) })
}

export async function fillIn($: EngineInterface, text: string): Promise<void> {
  const isMessage = !!(await readWriting($))
  live.draft = text
  await closeTags($)
  if (isMessage) await fillMessage($, text)
  else await fillShout($, text)
}
