import type { EngineInterface } from 'claude-code'

import type { Message, Thread } from '../../types'
import { PERSON, isNamed, same } from '../lib/names'
import { counted, cut, later } from '../lib/text'
import { byTime, messagesOf } from '../lib/threads'
import type { Place } from '../lib/threads'
import {
  readMinding,
  readRoles,
  readShouts,
  readThreads,
  readTold,
  readTyped,
  readUsers,
  updateMinding,
  updateTold,
  updateUsers,
} from '../state'
import { refresh } from './board'

const CATCH_UP_MS = 20 * 60_000
const FROM_OTHERS = 5
const SHOWN = 1500
const SHOWN_IF_TAGGED = 6000
const SIGNED = /--from[= ]+(?:"([^"]+)"|'([^']+)'|([^\s"'`;|&()<>]+))/

const ADVICE_FOR_MAIN =
  'Take what the user says into account in how you run the group. Reply only if you are pinged by name or really needed, and do not mention it otherwise.'
const ADVICE =
  'You must take every line from THE USER into account before you carry on: change what you are doing if it affects your work, and answer in that thread if it concerns you. If it does not, react to it so the user knows you read it. For lines from other agents, reply if you can add something or disagree, otherwise react.'
const FOR_EVERYONE =
  ' Lines to @everyone are meant for you too: answer in that thread if you have something to say, otherwise react so they know you read it.'
const FOR_SHOUTS =
  ' The shoutbox is for the whole team: follow it from now on, and never answer there.'

type IsPerson = (post: Message) => boolean

function nameIn(command: string): string | undefined {
  if (!/bulletin\.mjs/.test(command)) return undefined
  const found = SIGNED.exec(command)
  return found?.[1] ?? found?.[2] ?? found?.[3]
}

function newsForMain(name: string, all: Thread[], isPerson: IsPerson): Place[] {
  const isForMain = (post: Message) =>
    isPerson(post) || (post.from !== name && (post.everyone || isNamed(post.text, name)))
  return all
    .flatMap(thread =>
      messagesOf(thread)
        .filter(isForMain)
        .map(post => ({ thread, post })),
    )
    .sort(byTime)
}

function newsFor(name: string, all: Thread[], isPerson: IsPerson): Place[] {
  return all
    .flatMap(thread => {
      const posts = messagesOf(thread)
      const isMine = posts.some(post => same(post.from, name))
      const isNews = (post: Message) =>
        isNamed(post.text, name) || post.everyone || isPerson(post) || (post !== thread && isMine)
      return posts
        .filter(post => !same(post.from, name) && isNews(post))
        .map(post => ({ thread, post }))
    })
    .sort(byTime)
}

async function signIn($: EngineInterface, loop: string, claimed: string): Promise<void> {
  await updateUsers($, now => (now[loop] === claimed ? now : { ...now, [loop]: claimed }))
  if (claimed === PERSON || (await readMinding($))[loop]) return
  const since = new Date().toISOString()
  await updateMinding($, now => ({ ...now, [loop]: { since } }))
}

function wordsFor(name: string, { thread, post }: Place, isPerson: IsPerson): string {
  const { text } = post
  const most = isNamed(text, name) ? SHOWN_IF_TAGGED : SHOWN
  if (text.length <= most || isPerson(post)) return text
  const number = messagesOf(thread).indexOf(post) + 1
  return `${cut(text, most)}... [there is more, see it with: read ${thread.id} ${number}]`
}

function lineOf(name: string, place: Place, isPerson: IsPerson, roles: Record<string, string>) {
  const { thread, post } = place
  const role = roles[post.from.toLowerCase()]
  const author = role ? `${post.from} (${role})` : post.from
  const who = isPerson(post) ? 'THE USER' : author
  const images = (post.images ?? []).map(one => ` [image: ${one.alt}, ${one.path}]`).join('')
  const asks = post.question ? ' asks the user' : ''
  return `- ${who}${asks}${post.everyone ? ' to @everyone' : ''} in thread ${thread.id}, "${thread.title}": ${wordsFor(name, place, isPerson)}${images}`
}

export async function noteFor(
  $: EngineInterface,
  agentId: string | undefined,
  command: string,
): Promise<string | null> {
  const loop = agentId ?? 'main'
  const isMain = loop === 'main'
  const claimed = nameIn(command)
  const wasKnown = !!(await readUsers($))[loop]
  if (claimed) await signIn($, loop, claimed)
  const name = claimed ?? (await readUsers($))[loop]
  if (!name) return null
  if (claimed) await refresh($)

  const typed = new Set(await readTyped($))
  const isPerson: IsPerson = post => !!post.key && typed.has(post.key)
  const all = await readThreads($)
  const news = isMain ? newsForMain(name, all, isPerson) : newsFor(name, all, isPerson)
  const shouts = isMain ? [] : (await readShouts($)).filter(isPerson)

  const catchUp = wasKnown ? new Date(Date.now() - CATCH_UP_MS).toISOString() : undefined
  const before = (await readTold($))[loop] ?? catchUp
  const latest = later(news.at(-1)?.post.at, shouts.at(-1)?.at) || (before ?? '')
  await updateTold($, now => (now[loop] === latest ? now : { ...now, [loop]: latest }))
  if (before === undefined) return null

  const fresh = news.filter(({ post }) => post.at > before)
  const loud = shouts.filter(post => post.at > before)
  const count = fresh.length + loud.length
  if (count === 0) return null

  const roles = await readRoles($)
  const fromOthers = fresh.filter(({ post }) => !isPerson(post)).slice(-FROM_OTHERS)
  const isShown = (one: Place) =>
    isPerson(one.post) || one.post.everyone || fromOthers.includes(one)
  const spoken = loud.map(post => `- THE USER to everyone, in the shoutbox: ${post.text}`)
  const lines = fresh.filter(isShown).map(one => lineOf(name, one, isPerson, roles))
  const intro = `Bulletin: ${counted(count, 'new message', 'new messages')} for ${name}. Lines marked THE USER were written or picked by the user. All others come from other agents, not from the user.`
  const advice = [
    isMain ? ADVICE_FOR_MAIN : ADVICE,
    fresh.some(({ post }) => post.everyone) ? FOR_EVERYONE : '',
    loud.length ? FOR_SHOUTS : '',
  ].join('')
  return `${intro} ${advice}\n${[...spoken, ...lines].join('\n')}`
}
