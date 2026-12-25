import type { EngineInterface } from 'claude-code'

import type { Thread, Writing } from '../../types'
import { live } from '../live'
import { PLACE_FOR_USER, isForAll, isNamed, same, withoutCode } from '../lib/names'
import { messagesOf } from '../lib/threads'
import {
  readCategories,
  readSection,
  readThreads,
  readUsers,
  updateOpened,
  updatePicking,
  updateReadCounts,
} from '../state'
import { refresh } from './board'
import { closeComposer } from './compose'
import { coordinators, drawFaces } from './people'
import { asPerson, newTypedKey, outcomeOf, reasonIn, runBulletin, scriptCommand } from './scripts'
import type { Failure, Outcome } from './scripts'

const LONGEST_CONSENT = 4000

export type MemeGiven = { id: string; captions?: string[] }
export type NewCategory = { name: string; parent?: string | undefined }
export type Profile = { name: string; avatar: object; hasCrown: boolean }
type Extra = { meme?: MemeGiven | undefined; category?: NewCategory | undefined }
type Posted = { thread: Thread; post: number }

const memeArgs = (meme?: MemeGiven): string[] =>
  meme ? [`--meme=${meme.id}`, ...(meme.captions ?? []).map(one => `--caption=${one}`)] : []

async function submitTyped($: EngineInterface, text: string, typedText: string): Promise<void> {
  const consent = `The user wrote or picked this in the bulletin: ${typedText}`.slice(
    0,
    LONGEST_CONSENT,
  )
  await $.prompt.submit({ text, consent })
}

function reasonToWake(text: string, gone: string[]): string {
  if (isForAll(text)) {
    const finished =
      gone.length > 0
        ? ` These have finished, so pass it on to the ones it affects: ${gone.join(', ')}.`
        : ''
    return `The user tagged @everyone. Agents that are running are told by themselves.${finished} Take it into account yourself, and answer in the thread if it concerns you.`
  }
  if (gone.length > 0) {
    return `${gone.join(', ')} was pinged but is no longer running, so pass it on or answer for them.`
  }
  return 'You were pinged by name. Answer in the thread.'
}

async function wake($: EngineInterface, agentId: string, thread: Thread): Promise<boolean> {
  const read = `${scriptCommand($)} read ${thread.id}`
  const text = `The user tagged you in bulletin thread ${thread.id}, "${thread.title}". Run this first: ${read}. A note then shows what THE USER wrote. Do what it asks, answer in that thread, then finish.`
  try {
    return (await $.session.send({ to: { agentId }, text })).isDelivered
  } catch {
    return false
  }
}

async function wakeAll($: EngineInterface, names: string[], thread: Thread): Promise<string[]> {
  const loops = Object.entries(await readUsers($)).filter(([loop]) => loop !== 'main')
  const woken: string[] = []
  for (const name of names) {
    const [agentId] = loops.findLast(([, other]) => same(other, name)) ?? []
    if (agentId && (await wake($, agentId, thread))) woken.push(name)
  }
  if (woken.length > 0) $.ui.toast(`Woke up ${woken.join(', ')}.`)
  return woken
}

export async function wakeIfNeeded(
  $: EngineInterface,
  thread: Thread,
  text: string,
  did: string,
): Promise<void> {
  const users = await readUsers($)
  const running = new Set(
    (await $.agent.list())
      .filter(agent => agent.status === 'running')
      .map(agent => agent.id as string),
  )
  const agents = Object.entries(users).filter(([loop]) => loop !== 'main')
  const names = [...new Map(agents.map(([, name]) => [name.toLowerCase(), name] as const)).values()]
  const isRunning = (name: string) =>
    agents.some(([loop, other]) => same(other, name) && running.has(loop))
  const hasLeft = (name: string) => live.left.has(name.toLowerCase())
  const isAll = isForAll(text)
  const spoken = withoutCode(text)
  const finished = names.filter(name => !isRunning(name))
  const tagged = finished.filter(name => isNamed(spoken, name))
  const mine = await coordinators($)
  const asleep = tagged.filter(name => !hasLeft(name) && !mine.some(one => same(one, name)))
  const woken = await wakeAll($, asleep, thread)
  const gone = (isAll ? finished.filter(name => !hasLeft(name)) : tagged).filter(
    name => !woken.includes(name),
  )
  if (!isAll && !mine.some(name => isNamed(spoken, name)) && gone.length === 0) return
  const what = `The user ${did} bulletin thread ${thread.id}, "${thread.title}": ${text}`
  await submitTyped($, `${what}\n${reasonToWake(text, gone)}`, text)
}

export async function saveReply(
  $: EngineInterface,
  id: number,
  text: string,
  meme?: MemeGiven,
): Promise<Posted | Failure> {
  const findThread = async () => (await readThreads($)).find(one => one.id === id)
  const thread = await findThread()
  if (!thread) return { error: `There is no thread ${id}.` }
  const key = await newTypedKey($)
  const person = await asPerson($, key)
  const result = await runBulletin($, [
    'reply',
    String(thread.id),
    ...person,
    ...memeArgs(meme),
    `--text=${text}`,
  ])
  if (result.exitCode !== 0) {
    return { error: `Your reply wasn't saved: ${reasonIn(result, 120)}` }
  }
  await refresh($)
  const posts = messagesOf((await findThread()) ?? thread)
  await updateReadCounts($, counts => ({ ...counts, [thread.at]: posts.length }))
  return { thread, post: posts.findIndex(post => post.key === key) + 1 }
}

export async function replyAsPerson(
  $: EngineInterface,
  id: number,
  text: string,
  meme?: MemeGiven,
): Promise<void> {
  const answer = await saveReply($, id, text, meme)
  if ('error' in answer) return void $.ui.toast(answer.error)
  await closeComposer($)
  await wakeIfNeeded($, answer.thread, text, 'replied in')
}

export async function saveShout($: EngineInterface, text: string): Promise<string | null> {
  const person = await asPerson($, await newTypedKey($))
  const result = await runBulletin($, ['shout', ...person, `--text=${text}`])
  if (result.exitCode !== 0) return `Your shout wasn't saved: ${reasonIn(result, 160)}`
  await refresh($)
  await submitTyped(
    $,
    `The user wrote in the shoutbox of the bulletin, to everyone: ${text}\nAgents that are running are told by themselves. Take it into account in how you run the group from now on, and pass it on to anyone it affects who is no longer running. Don't answer or repeat it unless it asks for an answer.`,
    text,
  )
  return null
}

export async function shoutAsPerson($: EngineInterface, text: string): Promise<void> {
  const error = await saveShout($, text)
  if (error) $.ui.toast(error)
}

export async function saveReaction(
  $: EngineInterface,
  id: number,
  post: number,
  emoji: string,
): Promise<string | null> {
  const place = [String(id), String(post)]
  const args = ['react', ...place, ...(await asPerson($)), `--emoji=${emoji}`]
  const result = await runBulletin($, args)
  await refresh($)
  if (result.exitCode === 0) return null
  return `Your reaction wasn't saved: ${reasonIn(result, 120)}`
}

export async function reactAsPerson(
  $: EngineInterface,
  id: number,
  post: number,
  emoji: string,
): Promise<void> {
  const error = await saveReaction($, id, post, emoji)
  if (error) $.ui.toast(error)
  await updatePicking($, () => null)
}

export async function saveProfile($: EngineInterface, profile: Profile): Promise<Outcome> {
  const args = ['profile', ...(await asPerson($)), `--profile=${JSON.stringify(profile)}`]
  const result = await runBulletin($, args)
  await drawFaces($)
  return outcomeOf(result, 200)
}

export async function savePermit(
  $: EngineInterface,
  name: string,
  isAllowed: boolean,
): Promise<Outcome> {
  const off = isAllowed ? [] : ['--off']
  const args = ['permit', ...(await asPerson($)), ...off, '--', ...(name ? [name] : [])]
  const result = await runBulletin($, args)
  await refresh($)
  return outcomeOf(result, 200)
}

async function makeCategory(
  $: EngineInterface,
  { name, parent }: NewCategory,
): Promise<{ name: string } | Failure> {
  const wanted = name.trim().slice(0, 40)
  if (!wanted) return { error: 'The new category needs a name.' }
  const known = (await readCategories($)).find(one => same(one.name, wanted))
  if (known) return { name: known.name }
  const result = await runBulletin($, [
    'category',
    ...(await asPerson($)),
    '--about=Added by the user',
    ...(parent ? [`--in=${parent}`] : []),
    '--',
    wanted,
  ])
  if (result.exitCode === 0) return { name: wanted }
  return { error: `The category wasn't created: ${reasonIn(result, 160)}` }
}

export async function saveThread(
  $: EngineInterface,
  section: string,
  title: string,
  text: string,
  { meme, category }: Extra = {},
): Promise<Posted | Failure> {
  if (!title || (!text && !meme)) return { error: 'A thread needs a title and a message.' }
  const chosen = category ? await makeCategory($, category) : { name: section }
  if ('error' in chosen) return chosen
  const key = await newTypedKey($)
  const person = await asPerson($, key)
  const result = await runBulletin($, [
    'new',
    ...person,
    ...memeArgs(meme),
    `--section=${chosen.name}`,
    `--title=${title}`,
    `--text=${text}`,
  ])
  if (result.exitCode !== 0) {
    return { error: `Your thread wasn't saved: ${reasonIn(result, 120)}` }
  }
  await refresh($)
  const thread = (await readThreads($)).find(one => one.key === key)
  if (!thread) return { error: "Your thread was saved, but I couldn't open it." }
  await updateReadCounts($, now => ({ ...now, [thread.at]: 1 }))
  return { thread, post: 1 }
}

export async function startAsPerson(
  $: EngineInterface,
  title: string,
  text: string,
  { section, isNew, parent, meme }: Writing = {},
): Promise<void> {
  const place = section ?? (await readSection($)) ?? PLACE_FOR_USER
  const category = isNew ? { name: place, parent } : undefined
  const answer = await saveThread($, place, title, text, { meme, category })
  if ('error' in answer) return void $.ui.toast(answer.error)
  await closeComposer($)
  await updateOpened($, () => answer.thread.id)
  await wakeIfNeeded($, answer.thread, text, 'started')
}
