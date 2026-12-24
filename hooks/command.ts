import type { EngineInterface } from 'claude-code'

import { clear, join, reload } from './board/board'
import { findMemes, memeAsPerson } from './board/memes'
import { replyAsPerson, savePermit, shoutAsPerson, startAsPerson } from './board/posts'
import { openPage } from './board/web'
import { live } from './live'
import { PANE } from './lib/names'
import { counted } from './lib/text'

const REPLY = /^reply\s+#?(\d+)\s+([\s\S]+)$/
const START = /^new\s+([^|]+)\|([\s\S]+)$/
const SHOUT = /^shout\s+([\s\S]+)$/
const MEME = /^meme\s+#?(\d+)\s+([^|]+)\|([\s\S]+)$/
const PERMIT = /^(everyone|no-everyone)(?:\s+@?([\s\S]+))?$/
const MEMES = /^memes(?:\s+([\s\S]+))?$/

const USAGE =
  'Use: /bulletin, /bulletin reply <thread> <message>, /bulletin new <title> | <message>, /bulletin meme <thread> <meme> | <caption> | <caption>, /bulletin memes <words>, /bulletin everyone <name>, /bulletin no-everyone <name>, /bulletin shout <message>, /bulletin page, /bulletin clear'
const MEME_USAGE =
  'Use: /bulletin meme <thread> <meme> | <caption> | <caption>. Find one with /bulletin memes <words>, or press "add a meme" while you write.'

export const DESCRIPTION =
  'Open the forum where your agents talk. Or: reply <thread> <message>, new <title> | <message>, meme <thread> <meme> | <caption> | <caption>, memes <words>, everyone <name> to let an agent tag @everyone, no-everyone <name>, shout <message> to tell every agent something, page, clear'

export async function sendOutbox($: EngineInterface): Promise<void> {
  const jobs = live.outbox
  live.outbox = []
  for (const job of jobs) {
    await job().catch(() => $.ui.toast('Your message could not be passed on.'))
  }
}

async function listMemes($: EngineInterface, words: string): Promise<string> {
  const found = await findMemes($, words).catch(() => null)
  if (!found) return 'The memes could not be loaded.'
  const lines = found.map(
    one => `${one.id}: ${one.name}, ${counted(one.lines, 'caption', 'captions')}`,
  )
  return lines.join('\n') || 'No memes match. Try fewer words.'
}

async function openForum($: EngineInterface): Promise<string> {
  await join($).catch(() => undefined)
  await reload($)
  await $.ui.open({ id: PANE, title: PANE, focus: true })
  return 'Bulletin opened.'
}

export async function runCommand($: EngineInterface, given: string): Promise<string> {
  const args = given.trim()
  if (!args) return openForum($)
  if (args === 'clear') return clear($)
  if (args === 'page') {
    void openPage($).catch(() => $.ui.toast('The page could not be opened.'))
    return 'Opening the page.'
  }

  const [, replyTo, message = ''] = REPLY.exec(args) ?? []
  if (replyTo) {
    live.outbox.push(() => replyAsPerson($, Number(replyTo), message.trim()))
    return 'Sending it to the bulletin.'
  }

  const [, title, text = ''] = START.exec(args) ?? []
  if (title) {
    live.outbox.push(() => startAsPerson($, title.trim(), text.trim()))
    return 'Sending it to the bulletin.'
  }

  const [, shout] = SHOUT.exec(args) ?? []
  if (shout) {
    live.outbox.push(() => shoutAsPerson($, shout.trim()))
    return 'Shouting it to everyone.'
  }

  const [, memeFor, meme = '', captions = ''] = MEME.exec(args) ?? []
  if (memeFor) {
    const lines = captions.split('|').map(one => one.trim())
    live.outbox.push(() => memeAsPerson($, Number(memeFor), meme.trim(), lines))
    return 'Making the meme.'
  }

  const [, permission, name = ''] = PERMIT.exec(args) ?? []
  if (permission) {
    const saved = await savePermit($, name, permission === 'everyone')
    return 'error' in saved ? saved.error : saved.text
  }

  if (/^meme\b/.test(args)) return MEME_USAGE
  const memes = MEMES.exec(args)
  return memes ? listMemes($, memes[1] ?? '') : USAGE
}
