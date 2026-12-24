import type { EngineInterface } from 'claude-code'

import type { Meme } from '../../types'
import { same } from '../lib/names'
import { updateWriting } from '../state'
import { saveReply } from './posts'
import { reasonIn, runBulletin } from './scripts'

const NOT_LOADED = 'The memes could not be loaded.'

export async function findMemes($: EngineInterface, words: string): Promise<Meme[]> {
  const session = await $.session.id()
  const args = ['memes', '--json', '--session', session, `--search=${words}`]
  const result = await runBulletin($, args)
  if (result.exitCode !== 0) throw new Error(reasonIn(result, 160))
  return JSON.parse(result.stdout) as Meme[]
}

export async function searchMemes($: EngineInterface, words: string): Promise<void> {
  try {
    const found = await findMemes($, words)
    await updateWriting($, now => now && { ...now, found })
  } catch (error) {
    $.ui.toast(error instanceof Error ? error.message : NOT_LOADED)
  }
}

export async function memeAsPerson(
  $: EngineInterface,
  id: number,
  wanted: string,
  captions: string[],
): Promise<void> {
  const found = await findMemes($, wanted).catch(() => null)
  if (!found) return void $.ui.toast(NOT_LOADED)
  const exact = found.find(one => same(one.id, wanted) || same(one.name, wanted))
  const meme = exact ?? (found.length === 1 ? found[0] : undefined)
  if (!meme) {
    const names = found.slice(0, 5).map(one => one.id)
    const hint = found.length ? `Which one? ${names.join(', ')}` : `No meme matches "${wanted}".`
    return void $.ui.toast(hint)
  }
  const answer = await saveReply($, id, '', { id: meme.id, captions })
  $.ui.toast('error' in answer ? answer.error : `Posted ${meme.name}.`)
}
