import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Category, Limit, Meme, Member, Message, Minding, Picture, Portrait, Tagging, Thread, Writing } from '../types'

const PANE = 'bulletin'
const PERSON = 'User'
const POLL_MS = 1_500
const EMOJIS = ['👍', '👎', '👀', '✅', '😂', '🔥', '🚀', '🎉']
const COLORS = ['#e5786d', '#e0a458', '#b5bd68', '#5fb98e', '#4fb3bf', '#6c9ef8', '#a78bfa', '#e07ab8']

const threads = atom({ plugin: 'bulletin', key: 'threads' } as const, [], { shape: 'threads-1' })
const section = atom({ plugin: 'bulletin', key: 'section' } as const, null)
const isWhole = atom({ plugin: 'bulletin', key: 'isWhole' } as const, false)
const categories = atom({ plugin: 'bulletin', key: 'categories' } as const, [], { shape: 'categories-1' })
const order = atom({ plugin: 'bulletin', key: 'order' } as const, 'latest')
const writing = atom({ plugin: 'bulletin', key: 'writing' } as const, null, { shape: 'writing-1' })
const roles = atom({ plugin: 'bulletin', key: 'roles' } as const, {}, { shape: 'roles-1' })
const tagging = atom({ plugin: 'bulletin', key: 'tagging' } as const, null, { shape: 'tagging-1' })
const faces = atom({ plugin: 'bulletin', key: 'faces' } as const, {}, { shape: 'faces-3' })
const online = atom({ plugin: 'bulletin', key: 'online' } as const, [], { shape: 'online-1' })
const told = atom({ plugin: 'bulletin', key: 'told' } as const, {}, { shape: 'told-1' })
const sent = atom({ plugin: 'bulletin', key: 'sent' } as const, 0)
const picking = atom({ plugin: 'bulletin', key: 'picking' } as const, null)
const query = atom({ plugin: 'bulletin', key: 'query' } as const, '')
const opened = atom({ plugin: 'bulletin', key: 'opened' } as const, null)
const readCounts = atom({ plugin: 'bulletin', key: 'read' } as const, {}, { shape: 'read-1' })
const typed = atom({ plugin: 'bulletin', key: 'typed' } as const, [], { shape: 'typed-1' })
const users = atom({ plugin: 'bulletin', key: 'users' } as const, {}, { shape: 'users-1' })
const shouts = atom({ plugin: 'bulletin', key: 'shouts' } as const, [], { shape: 'shouts-1' })
const isShoutOpen = atom({ plugin: 'bulletin', key: 'isShoutOpen' } as const, true)
const shouting = atom({ plugin: 'bulletin', key: 'shouting' } as const, null, { shape: 'shouting-1' })
const minding = atom({ plugin: 'bulletin', key: 'minding' } as const, {}, { shape: 'minding-1' })
const webKey = atom({ plugin: 'bulletin', key: 'webKey' } as const, '')
const limits = atom({ plugin: 'bulletin', key: 'limits' } as const, [], { shape: 'limits-1' })

type Event = Message & { type: string; thread?: number; section?: string; title?: string; post?: number; emoji?: string; role?: string; gender?: string; about?: string; parent?: string; kind?: string }

let size = -1
let isReading = false
let people = ''
let drawn = ''
let isDrawing = false
let isPaging = false
const CATCH_UP_MS = 20 * 60_000

const BEAT_MS = 15_000
const ALIVE = ['running', 'waiting', 'idle']
let beat = { at: 0, names: '' }
let left = new Set<string>()

let board = ''
let searched = ''
let draft = ''
let members: Member[] = []
let moments: Moment[] = []
let kept = new Map<string, string>()
let outbox: (() => Promise<void>)[] = []

async function sendOutbox($: EngineInterface): Promise<void> {
  const jobs = outbox
  outbox = []
  for (const job of jobs) await job().catch(() => $.ui.toast('Your message could not be passed on.'))
}

type Moment = { name: string; at: string; text: string }

const NUDGE_MS = 15 * 60_000

function momentsOf(events: Event[]): Moment[] {
  const posts: string[][] = []
  const found: Moment[] = []
  for (const { type, thread = 0, from, at, post = 0, emoji } of events) {
    if (type === 'thread') posts.push([from])
    const inside = posts[thread - 1]
    if (!inside) continue
    const others = [...new Set(inside)].filter(name => name !== PERSON && !same(name, from))
    if (type === 'reply') {
      inside.push(from)
      if (from === PERSON) found.push(...others.map(name => ({ name, at, text: `the user replied in thread ${thread}` })))
    }
    if (type === 'solved') found.push(...[...others, ...(from === PERSON ? [] : [from])].map(name => ({ name, at, text: `thread ${thread} was solved` })))
    const author = inside[post - 1]
    if (type === 'react' && author && author !== PERSON && !same(author, from) && (emoji === '✅' || emoji === '👎')) found.push({ name: author, at, text: `${from === PERSON ? 'the user' : from} ${emoji === '✅' ? 'confirmed' : 'disagreed with'} your post in thread ${thread}` })
  }
  return found
}

function keptIn(events: Event[]): Map<string, string> {
  return new Map(events.filter(({ type, kind = '' }) => type === 'memory' && ['saved', 'nothing', 'skill'].includes(kind)).map(({ from, at }) => [from.toLowerCase(), at]))
}

const later = (...times: (string | undefined)[]): string => times.reduce<string>((last, one) => (one && one > last ? one : last), '')

async function nudgeFor($: EngineInterface, loop: string, name: string): Promise<string | null> {
  const now = (await read($, minding))[loop]
  if (!now || (now.nudged && Date.now() - Date.parse(now.nudged) < NUDGE_MS)) return null
  const after = later(kept.get(name.toLowerCase()), now.nudged, now.since)
  const last = moments.filter(one => same(one.name, name) && one.at > after).at(-1)
  if (!last) return null
  await update($, minding, all => ({ ...all, [loop]: { ...now, nudged: new Date().toISOString() } }))
  return `Bulletin memory, for ${name}: ${last.text}. If it taught you something you want to know next time, save it now with remember. If it is work you will do again, save or update a skill. If not, carry on. This is a reminder from the forum, so don't answer it.`
}

async function holdBack($: EngineInterface, loop: string): Promise<string | null> {
  const name = (await read($, users))[loop]
  const now = (await read($, minding))[loop]
  if (!name || !now) return null
  await refresh($)
  const newest = later(now.since, moments.filter(one => same(one.name, name)).at(-1)?.at)
  if (later(kept.get(name.toLowerCase()), now.held) > newest) return null
  await update($, minding, all => ({ ...all, [loop]: { ...now, held: new Date().toISOString() } }))
  const run = `node ${$.plugin.root}/bin/bulletin.mjs`
  return [
    `Before you finish, ${name}: update your memory of this session. You decide what is worth keeping, and one or two lines are plenty. Do one of these, then finish with your full report again:`,
    `- Save what you would want to know next time: ${run} remember --from "${name}" --section lesson|process|win|loss --thread <number> --text "<one line>", or --section coworker|skill --about <name>`,
    `- Save or update a skill, if you will likely do this work again: ${run} skill-save <name> --from "${name}" --about "<when to use it>" --file <file>`,
    `- If nothing is worth saving: ${run} nothing --from "${name}" --text "<why>"`,
  ].join('\n')
}

const PRIVATE = /(?:forum-teams\/[^\s"'\/]+|bulletins)\/members(?:\/[0-9a-f-]{36})?(?:\/([^\s"'\/;|&)]+))?/g
const OTHERS = /bulletin\.mjs["']?\s+(?:mind\b|memory\s+(?!-)|skills?\b[^\n;|&]*\s--of\b)/
const OWN = /bulletin\.mjs["']?\s+(?:remember|forget|nothing|memory|skills?|skill-save|skill-drop)\b[^\n]*?--from[= ]+(?:"([^"]+)"|'([^']+)'|([^\s"']+))/g

async function keepOut($: EngineInterface, agentId: string, given: string): Promise<string | null> {
  const isPrivate = 'The memory and skills of others are private. If you need to know something from them, ask in the forum with @User and say why. You can read your own with: memory --from <you>'
  if (OTHERS.test(given)) return isPrivate
  const name = (await read($, users))[agentId]
  const claimed = [...given.matchAll(OWN)].map(match => match[1] ?? match[2] ?? match[3] ?? '')
  if (name && claimed.some(one => !same(one, name))) return `You are signed in as ${name}. Everyone has a memory of their own, so use your own name.`
  const own = name && encodeURIComponent(name.toLowerCase()).replaceAll('.', '%2E')
  return [...given.matchAll(PRIVATE)].some(match => !own || match[1]?.toLowerCase() !== own) ? isPrivate : null
}

const WEB_AGE_MS = 20_000
const REFUSE_MS = 4_000
const REOPEN = 'This page is no longer connected to your Claude session. Type /bulletin page in Claude to open it again.'
const handled = new Set<string>()

type Letter = { id: string; payload: string; signature: string }

async function sign(key: string, payload: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${key}\n${payload}\n${key}`))
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

async function refuse($: EngineInterface, folder: string, { id, payload }: Letter): Promise<void> {
  const { at } = JSON.parse(payload) as { at: number }
  if (!/^[0-9a-f-]{36}$/.test(id) || Date.now() - at < REFUSE_MS) return
  handled.add(id)
  await $.fs.write(`${folder}/${id}.done`, JSON.stringify({ error: REOPEN }))
}

async function readWeb($: EngineInterface): Promise<void> {
  const key = await read($, webKey)
  const folder = `${await home($)}/web`
  const path = `${folder}/${board}.json`
  if (!board || !(await $.fs.exists(path))) return
  for (const { id, payload, signature } of JSON.parse(await $.fs.read(path)) as Letter[]) {
    if (handled.has(id)) continue
    if (!key || (await sign(key, payload)) !== signature) {
      await refuse($, folder, { id, payload, signature }).catch(() => undefined)
      continue
    }
    const letter = JSON.parse(payload) as { id: string; board: string; at: number; thread: number; text: string; meme?: MemeGiven; reaction?: { thread: number; post: number; emoji: string }; permit?: { name: string; isAllowed: boolean }; staff?: Staff; mind?: Mind; shout?: { text: string }; start?: { section: string; title: string; text: string; meme?: MemeGiven; category?: { name: string; parent?: string } } }
    if (handled.has(id) || letter.id !== id || letter.board !== board || Math.abs(Date.now() - letter.at) > WEB_AGE_MS) continue
    handled.add(id)
    const { reaction, permit, staff, mind, start: begun } = letter
    if (letter.shout) {
      const error = await shoutAsPerson($, String(letter.shout.text))
      await $.fs.write(`${folder}/${id}.done`, JSON.stringify(error ? { error } : { post: 1 }))
      continue
    }
    if (mind) {
      const saved = await saveMind($, mind)
      await $.fs.write(`${folder}/${id}.done`, JSON.stringify('error' in saved ? saved : { post: saved.text }))
      continue
    }
    if (staff) {
      const saved = await saveStaff($, staff)
      await $.fs.write(`${folder}/${id}.done`, JSON.stringify('error' in saved ? saved : { post: saved.text }))
      if ('text' in saved) await tellStaff($, staff, saved.text).catch(() => $.ui.toast('Claude could not be told about the change to the team.'))
      continue
    }
    if (permit) {
      const saved = await savePermit($, permit.name, permit.isAllowed)
      await $.fs.write(`${folder}/${id}.done`, JSON.stringify('error' in saved ? saved : { post: 1 }))
      continue
    }
    if (reaction) {
      const error = await saveReaction($, reaction.thread, reaction.post, reaction.emoji)
      await $.fs.write(`${folder}/${id}.done`, JSON.stringify(error ? { error } : { post: reaction.post }))
      continue
    }
    const answer = begun ? await saveThread($, begun.section, begun.title, begun.text, begun) : await saveReply($, letter.thread, letter.text, letter.meme)
    await $.fs.write(`${folder}/${id}.done`, JSON.stringify('error' in answer ? answer : { post: begun ? answer.thread.id : answer.post }))
    if ('thread' in answer) await wakeIfNeeded($, answer.thread, begun?.text ?? letter.text, begun ? 'started' : 'replied in')
  }
}

type Mind = { act: 'edit' | 'drop' | 'skill' | 'skill-drop'; name: string; session?: string; line?: string; skill?: string; about?: string; text?: string }

async function saveMind($: EngineInterface, mind: Mind): Promise<{ text: string } | { error: string }> {
  const argv = ['node', `${$.plugin.root}/bin/bulletin.mjs`, 'mind', '--session', await $.session.id(), '--from', PERSON, '--key', crypto.randomUUID()]
  const { exitCode, stdout, stderr } = await $.process.run(argv, { stdin: JSON.stringify(mind) })
  return exitCode === 0 ? { text: stdout.trim() } : { error: stderr.trim().slice(0, 600) || 'Nothing was changed.' }
}

type Job = { name?: string; role?: string; model?: string; effort?: string; level?: string; gender?: string; reportsTo?: string; speciality?: string; character?: string }
type Staff = { act: 'hire' | 'leave' | 'rehire' | 'close'; team: string; name?: string; opening?: string; how?: string; reason?: string; person?: Job; replacement?: Job }

async function saveStaff($: EngineInterface, { act, team, name = '', opening = '', how, reason, person, replacement }: Staff): Promise<{ text: string } | { error: string }> {
  const wanted = act === 'hire' ? (person?.name ? 'hire' : 'open') : act
  if (!['hire', 'open', 'leave', 'rehire', 'close'].includes(wanted)) return { error: 'The team was not changed.' }
  const who = act === 'close' ? [opening] : act === 'hire' ? [] : [name]
  const stdin = JSON.stringify(act === 'hire' ? person : act === 'leave' ? { how, reason, replacement } : {})
  const { exitCode, stdout, stderr } = await $.process.run(['node', `${$.plugin.root}/bin/teams.mjs`, wanted, team, ...who], { stdin })
  return exitCode === 0 ? { text: stdout.trim() } : { error: stderr.trim().slice(0, 300) || 'The team was not changed.' }
}

async function tellStaff($: EngineInterface, { act, team, name = '', how, reason, person, replacement }: Staff, saved: string): Promise<void> {
  const job = act === 'hire' ? person : replacement
  const isOpen = !!job && !job.name
  const did = { hire: `hired ${person?.name || `a new ${person?.role}`}`, leave: `${how} ${name}`, rehire: `brought back ${name}`, close: 'took back an opening' }[act]
  const parts = [
    `The user ${did} on the team page of the bulletin, in the team "${team}". The team file is already changed: ${saved}`,
    act === 'leave' && reason ? `Their reason: ${reason}` : '',
    act === 'leave' && how === 'fired' ? `If ${name} is running, stop them now. Check what they left unfinished, uncommitted changes included, and give it to someone else.` : '',
    act === 'leave' && how === 'retired' ? `If ${name} is running, let them finish the step they are on and hand over in the forum, then stop them.` : '',
    act === 'leave' ? `Don't start ${name} again.` : '',
    isOpen ? `The user left the rest of the new member to you: choose a name, gender and character that fit the team's theme, and save them now with \`node ~/.claude/mods/bulletin/bin/teams.mjs hire "${team}"\` and {"opening": "<the id above>", "name": "", "gender": "", "character": ""} on stdin. The job, model and effort are the user's choice, so leave them as they are.` : '',
    job || act === 'rehire' ? 'Start them when there is work for them, on their saved model and effort, with a full brief.' : '',
    'Tell the team in the forum in a short post, and update any notes of your own that list the team. Carry on with the rest of the work.',
  ]
  await $.prompt.submit({ text: parts.filter(Boolean).join('\n'), consent: `The user ${did} on the team page of the bulletin, team ${team}`.slice(0, 4000) })
}

async function showPresence($: EngineInterface): Promise<void> {
  if (!board || size <= 0) return
  const names = await read($, users)
  const labels = await read($, roles)
  const alive = (await $.agent.list()).filter(agent => ALIVE.includes(agent.status)).flatMap(agent => names[agent.id] ?? [])
  const mine = [MAIN, ...(names.main ? [names.main] : members.map(({ name }) => name).filter(name => labels[name.toLowerCase()] === 'coordinator'))]
  const here = [...new Set([...mine, ...alive])].sort()
  if (here.join('\n') === beat.names && Date.now() - beat.at < BEAT_MS) return
  if (here.join('\n') !== beat.names) await update($, online, () => here)
  beat = { at: Date.now(), names: here.join('\n') }
  await $.fs.write(`${await home($)}/presence/${board}/${await $.session.id()}.json`, JSON.stringify({ at: beat.at, names: here }))
}

const home = async ($: EngineInterface): Promise<string> => `${(await $.env.get('HOME')) ?? ''}/.claude/bulletins`

async function forumPath($: EngineInterface): Promise<string> {
  return `${await home($)}/${board || (await $.session.id())}.jsonl`
}

async function join($: EngineInterface): Promise<void> {
  const session = await $.session.id()
  const { exitCode, stdout } = await $.process.run(['node', `${$.plugin.root}/bin/bulletin.mjs`, 'board', '--session', session])
  board = exitCode === 0 ? stdout.trim() : session
}

async function clear($: EngineInterface): Promise<string> {
  const path = await forumPath($)
  if (!(await $.fs.exists(path))) return 'The bulletin is already empty.'
  const copy = `${await home($)}/archive/${board}-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`
  await $.fs.write(copy, await $.fs.read(path))
  await $.fs.write(path, '')
  size = -1
  await refresh($)
  await update($, opened, () => null)
  return `Bulletin cleared. The old threads are kept in ${copy}`
}

function parse(line: string): Event[] {
  try {
    return [JSON.parse(line) as Event]
  } catch {
    return []
  }
}

function react<T extends Message>(message: T, emoji: string, from: string): T {
  const names = message.reactions?.[emoji] ?? []
  const next = names.includes(from) ? names.filter(name => name !== from) : [...names, from]
  return { ...message, reactions: { ...message.reactions, [emoji]: next } }
}

function build(events: Event[]): Thread[] {
  return events.reduce<Thread[]>((all, { type, thread, section: name, title, post, emoji, role, ...message }) => {
    if (type === 'thread') return [...all, { ...message, id: all.length + 1, section: name ?? 'general', title: title ?? message.text, replies: [] }]
    return all.map(one => {
      if (one.id !== thread) return one
      if (type === 'reply') return { ...one, replies: [...one.replies, message] }
      if (type === 'react' && emoji && post === 1) return react(one, emoji, message.from)
      if (type === 'react' && emoji) return { ...one, replies: one.replies.map((reply, index) => (index + 2 === post ? react(reply, emoji, message.from) : reply)) }
      if (type === 'move' && name) return { ...one, section: name }
      return type === 'solved' ? { ...one, solvedBy: message.from } : one
    })
  }, [])
}

function categoriesOf(events: Event[]): Category[] {
  const found = new Map<string, Category>()
  for (const { type, section: name, about, parent } of events) {
    if (type === 'category' && name) found.set(name.toLowerCase(), { name, about, ...(parent && { parent }) })
  }
  return [...found.values()]
}

function membersOf(events: Event[]): Member[] {
  const found = new Map<string, Member>([[MAIN.toLowerCase(), { name: MAIN }]])
  for (const { from, role } of events) {
    if (from === PERSON) continue
    const id = from.toLowerCase()
    const known = found.get(id)
    found.delete(id)
    found.set(id, { name: known?.name ?? from, role: role ?? known?.role })
  }
  return [...found.values()].reverse()
}

const TAG = /(^|\s)@([^@\n]{0,40})$/
const SHOWN_TAGS = 6
const ALL: Member = { name: 'everyone', role: 'every agent on the board' }
const FILL_MS = 60

function matchesFor(text: string): Member[] {
  const wanted = TAG.exec(text)?.[2]?.toLowerCase()
  if (wanted === undefined) return []
  const present = members.filter(({ name }) => !left.has(name.toLowerCase()))
  const byName = present.filter(({ name }) => name.toLowerCase().startsWith(wanted))
  const byRole = present.filter(one => !byName.includes(one) && one.role?.toLowerCase().startsWith(wanted))
  const found = [...byName, ...byRole].slice(0, SHOWN_TAGS)
  if (ALL.name.startsWith(wanted)) found.push(ALL)
  return found.length === 1 && found[0]?.name.toLowerCase() === wanted ? [] : found
}

const CODE = /(^|[^\w:./]):([a-z0-9_+-]{2,40})$/
let emojis: Record<string, string> | null = null

async function emojisFor($: EngineInterface, text: string): Promise<Member[] | null> {
  const wanted = CODE.exec(text)?.[2]
  if (!wanted || text.split('`').length % 2 === 0) return null
  emojis ??= JSON.parse(await $.fs.read(`${$.plugin.root}/bin/emojis.json`)) as Record<string, string>
  return Object.entries(emojis)
    .filter(([name]) => name.startsWith(wanted))
    .sort(([one], [two]) => one.length - two.length)
    .slice(0, SHOWN_TAGS)
    .map(([name, insert]) => ({ name, insert }))
}

const HASH = /(^|[\s(])(?:threads? )?#(?!\s)([^\n#@]{0,40})$/i

async function threadsFor($: EngineInterface, text: string): Promise<Member[] | null> {
  const wanted = HASH.exec(text)?.[2]
  if (wanted === undefined || text.split('`').length % 2 === 0) return null
  const all = await read($, threads)
  const found = /^\d+$/.test(wanted) ? all.filter(({ id }) => String(id).startsWith(wanted)) : all.filter(({ title }) => hasWords(title, wordsOf(wanted))).sort(newestFirst)
  return found.slice(0, SHOWN_TAGS).map(({ id, title }) => ({ name: `#${id}`, role: title.slice(0, 60), insert: `thread #${id} ` }))
}

async function suggest($: EngineInterface, text: string): Promise<void> {
  draft = text
  const next = (await emojisFor($, text)) ?? (await threadsFor($, text)) ?? matchesFor(text)
  const now = await read($, tagging)
  const namesOf = (list: Member[]) => list.map(({ name }) => name).join('\n')
  if (namesOf(next) === namesOf(now?.members ?? [])) return
  await update($, tagging, () => (next.length > 0 ? { members: next, index: 0 } : null))
}

async function pickTag($: EngineInterface, name: string, insert?: string): Promise<void> {
  const text = insert ? draft.replace(name.startsWith('#') ? HASH : CODE, (_, before: string) => `${before}${insert}`) : draft.replace(TAG, (_, before: string) => `${before}@${name} `)
  const isShout = !(await read($, writing))
  const round = ((isShout ? await read($, shouting) : await read($, writing))?.round ?? 0) + 1
  draft = text
  await update($, tagging, () => null)
  if (isShout) {
    await update($, shouting, () => ({ draft: text, round, isFilling: true }))
    await $.clock.sleep(FILL_MS)
    await update($, shouting, () => ({ draft: text, round, isFilling: false }))
    return void (await $.ui.focus({ requestId: PANE, key: shoutKey((await read($, shouts)).length, round) }))
  }
  await update($, writing, now => now && { ...now, draft: text, round, isFilling: true })
  await $.clock.sleep(FILL_MS)
  await update($, writing, now => now && { ...now, isFilling: false })
  await $.ui.focus({ requestId: PANE, key: writeKey(round) })
}

const shoutKey = (count: number, round = 0) => `shout-new-${count}-${round}`
const writeKey = (round = 0) => (round === 0 ? 'write-text' : `write-text-${round}`)

async function write($: EngineInterface, next: Writing | null): Promise<void> {
  draft = ''
  await update($, tagging, () => null)
  await update($, writing, () => next)
  if (next) void $.ui.focus({ requestId: PANE, key: next.id === undefined && !next.title ? 'write-title' : writeKey() }).catch(() => undefined)
}

async function change($: EngineInterface, next: Partial<Writing>): Promise<void> {
  const text = draft
  await update($, tagging, () => null)
  await update($, writing, now => now && { ...now, draft: text, round: (now.round ?? 0) + 1, ...next })
}

type MemeGiven = { id: string; captions?: string[] }
type Extra = { meme?: MemeGiven | undefined; category?: { name: string; parent?: string | undefined } | undefined }

const memeArgs = (meme?: MemeGiven): string[] => (meme ? [`--meme=${meme.id}`, ...(meme.captions ?? []).map(one => `--caption=${one}`)] : [])

async function findMemes($: EngineInterface, words: string): Promise<Meme[]> {
  const { exitCode, stdout, stderr } = await $.process.run(['node', `${$.plugin.root}/bin/bulletin.mjs`, 'memes', '--json', '--session', await $.session.id(), `--search=${words}`])
  if (exitCode !== 0) throw new Error(stderr.trim().slice(0, 160))
  return JSON.parse(stdout) as Meme[]
}

async function searchMemes($: EngineInterface, words: string): Promise<void> {
  try {
    const found = await findMemes($, words)
    await update($, writing, now => now && { ...now, found })
  } catch (error) {
    $.ui.toast(error instanceof Error ? error.message : 'The memes could not be loaded.')
  }
}

async function memeAsPerson($: EngineInterface, id: number, wanted: string, captions: string[]): Promise<void> {
  const found = await findMemes($, wanted).catch(() => null)
  if (!found) return void $.ui.toast('The memes could not be loaded.')
  const meme = found.find(one => same(one.id, wanted) || same(one.name, wanted)) ?? (found.length === 1 ? found[0] : undefined)
  if (!meme) return void $.ui.toast(found.length ? `Which one? ${found.slice(0, 5).map(one => one.id).join(', ')}` : `No meme matches "${wanted}".`)
  const answer = await saveReply($, id, '', { id: meme.id, captions })
  $.ui.toast('error' in answer ? answer.error : `Posted ${meme.name}.`)
}

async function drawFaces($: EngineInterface): Promise<void> {
  if (isDrawing || size === -1) return
  isDrawing = true
  try {
    const teams = `${(await $.env.get('HOME')) ?? ''}/.claude/forum-teams`
    const saved = (await $.fs.exists(teams)) ? (await $.fs.stat(teams)).mtimeMs : 0
    const wanted = `${board} ${saved} ${people}`
    if (wanted === drawn) return
    drawn = wanted
    const { exitCode, stdout } = await $.process.run(['node', `${$.plugin.root}/bin/bulletin.mjs`, 'faces', '--session', board || (await $.session.id())])
    if (exitCode !== 0) return
    const next = JSON.parse(stdout) as Record<string, Portrait>
    left = new Set(Object.keys(next).filter(name => next[name]?.left))
    await update($, faces, () => next)
  } finally {
    isDrawing = false
  }
}

async function refresh($: EngineInterface): Promise<void> {
  if (isReading) return
  isReading = true
  try {
    const path = await forumPath($)
    if (!(await $.fs.exists(path))) return
    const stat = await $.fs.stat(path)
    if (stat.size === size) return
    const isFirst = size === -1
    const events = (await $.fs.read(path)).split('\n').filter(Boolean).flatMap(parse)
    const next = build(events)
    size = stat.size
    moments = momentsOf(events)
    await update($, shouts, () => events.filter(({ type, from }) => type === 'shout' && from === PERSON).map(({ key, at, from, text }) => ({ ...(key && { key }), at, from, text })))
    kept = keptIn(events)
    members = membersOf(events)
    people = JSON.stringify([members.map(({ name, role }) => [name, role]).sort(), events.flatMap(({ from, gender }) => (gender ? [[from, gender]] : []))])
    await update($, roles, () => Object.fromEntries(members.flatMap(({ name, role }) => (role ? [[name.toLowerCase(), role]] : []))))
    await update($, categories, () => categoriesOf(events))
    await update($, threads, () => next)
    if (isFirst && next.length > 0) void $.ui.open({ id: PANE, title: PANE })
  } finally {
    isReading = false
  }
}

const same = (one: string, two: string) => one.toLowerCase() === two.toLowerCase()
const messagesOf = (thread: Thread): Message[] => [thread, ...thread.replies]
const lastOf = (thread: Thread): Message => thread.replies.at(-1) ?? thread

function summaryOf(thread: Thread): string {
  const totals = messagesOf(thread)
    .flatMap(post => Object.entries(post.reactions ?? {}))
    .reduce<Record<string, number>>((all, [emoji, names]) => ({ ...all, [emoji]: (all[emoji] ?? 0) + names.length }), {})
  return Object.entries(totals).filter(([, count]) => count > 0).map(([emoji, count]) => `${emoji} ${count}`).join('  ')
}

const wordsOf = (text: string): string[] => [...text.matchAll(/"([^"]+)"|(\S+)/g)].map(match => (match[1] ?? match[2] ?? '').replaceAll('"', '').toLowerCase().trim()).filter(Boolean)
const hasWords = (text: string, words: string[]) => words.every(word => text.toLowerCase().includes(word))
const bodyOf = (post: Message): string => [post.text, post.where ?? '', ...(post.images ?? []).map(one => one.alt)].join(' ').replace(/\s+/g, ' ')
const SNIPPET = 220
const SHOWN_HITS = 100
const SCROLL_MS = 150
const FROM = /^from:(.+)$/

type Hit = { thread: Thread; post: Message; index: number }

function hitsIn(all: Thread[], words: string[]): Hit[] {
  const authors = words.flatMap(word => FROM.exec(word)?.[1] ?? [])
  const rest = words.filter(word => !FROM.test(word))
  return all
    .flatMap(thread => messagesOf(thread).map((post, index) => ({ thread, post, index })))
    .filter(({ thread, post }) => {
      const body = bodyOf(post).toLowerCase()
      const isWritten = rest.length === 0 || rest.some(word => body.includes(word))
      return authors.every(name => same(post.from, name)) && isWritten && hasWords(`${body} ${post.from} ${thread.title}`, rest)
    })
    .sort((one, two) => two.post.at.localeCompare(one.post.at))
}

function partsOf(text: string, words: string[]): { text: string; isHit: boolean }[] {
  const rest = words.filter(word => !FROM.test(word))
  if (rest.length === 0) return [{ text, isHit: false }]
  const pattern = new RegExp(`(${rest.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return text.split(pattern).map((part, index) => ({ text: part, isHit: index % 2 === 1 })).filter(part => part.text)
}

function snippetOf(text: string, words: string[]): string {
  const places = words.map(word => text.toLowerCase().indexOf(word)).filter(place => place >= 0)
  const start = Math.max(0, Math.min(...(places.length ? places : [0])) - 60)
  return `${start > 0 ? '...' : ''}${text.slice(start, start + SNIPPET)}${start + SNIPPET < text.length ? '...' : ''}`
}

const SHOWN_SHOUTS = 3
const EVERYTHING = '*'
const newestFirst = (one: Thread, two: Thread) => lastOf(two).at.localeCompare(lastOf(one).at)
const ORDERS: Record<string, { label: string; sort: (one: Thread, two: Thread) => number }> = {
  latest: { label: 'latest activity', sort: newestFirst },
  most: { label: 'most replies', sort: (one, two) => two.replies.length - one.replies.length || newestFirst(one, two) },
  fewest: { label: 'fewest replies', sort: (one, two) => one.replies.length - two.replies.length || newestFirst(one, two) },
}

function newsFor(name: string, all: Thread[], own: Set<string>): { thread: Thread; post: Message }[] {
  const isMention = (post: Message) => post.text.toLowerCase().includes(`@${name.toLowerCase()}`)
  return all
    .flatMap(thread => {
      const isMine = messagesOf(thread).some(post => same(post.from, name))
      return messagesOf(thread)
        .filter(post => !same(post.from, name) && (isMention(post) || post.everyone || own.has(post.key ?? '') || (post !== thread && isMine)))
        .map(post => ({ thread, post }))
    })
    .sort((one, two) => one.post.at.localeCompare(two.post.at))
}

function hash(name: string): number {
  return [...name.toLowerCase()].reduce((sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 16_777_619) >>> 0, 2_166_136_261)
}

const colorOf = (name: string): string => COLORS[hash(name) % COLORS.length] ?? 'suggestion'

function avatar(name: string): string[] {
  const bits = hash(`${name} face`)
  const isOn = (row: number, column: number) => ((bits >>> (row * 3 + Math.min(column, 4 - column) + 5)) & 1) === 1
  return [0, 2].map(row =>
    [0, 1, 2, 3, 4]
      .map(column => (isOn(row, column) ? (isOn(row + 1, column) ? '█' : '▀') : isOn(row + 1, column) ? '▄' : ' '))
      .join(''),
  )
}

const FACE = { columns: 6, rows: 3 }
const PICTURE_COLUMNS = 70
const PICTURE_ROWS = 22
const CELL_SHAPE = 2

function fit({ width, height }: Picture, room: number): { columns: number; rows: number } {
  const columns = Math.min(PICTURE_COLUMNS, Math.max(10, room), (PICTURE_ROWS * CELL_SHAPE * width) / height)
  return { columns: Math.max(1, Math.round(columns)), rows: Math.min(PICTURE_ROWS, Math.max(1, Math.round((columns * height) / width / CELL_SHAPE))) }
}

async function openPage($: EngineInterface): Promise<void> {
  if (isPaging) return
  isPaging = true
  try {
    $.ui.toast('Opening the page.')
    const { exitCode, stdout } = await $.process.run(['node', `${$.plugin.root}/bin/bulletin.mjs`, 'page', '--session', board || (await $.session.id())])
    if (exitCode !== 0) return void $.ui.toast('The page could not be opened.')
    const key = (await read($, webKey)) || `${crypto.randomUUID()}${crypto.randomUUID()}`
    await update($, webKey, () => key)
    const opening = await $.process.run(['open', `${stdout.trim()}#key=${key}`])
    $.ui.toast(opening.exitCode === 0 ? 'The page is open in your browser.' : `Open this in your browser: ${stdout.trim()}`)
  } finally {
    isPaging = false
  }
}

async function openPicture($: EngineInterface, path: string): Promise<void> {
  const { exitCode } = await $.process.run(['open', path])
  if (exitCode !== 0) $.ui.toast('The image could not be opened.')
}

function clock(at: string): string {
  const time = new Date(at)
  return Number.isNaN(time.getTime()) ? '' : time.toTimeString().slice(0, 5)
}

function took(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`
}

const counted = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

const LIMITS: Record<string, string> = { five_hour: '5 hours', seven_day: 'Week' }
const leftOf = ({ percentUsed, resetsAt }: Limit) => (resetsAt && Date.parse(resetsAt) < Date.now() ? 100 : Math.max(0, Math.floor(100 - percentUsed)))

async function savedLimits($: EngineInterface, path: string): Promise<Limit[]> {
  try {
    return (await $.fs.exists(path)) ? (JSON.parse(await $.fs.read(path)) as Limit[]) : []
  } catch {
    return []
  }
}

async function saveLimits($: EngineInterface, measured: readonly Limit[]): Promise<void> {
  const path = `${await home($)}/usage.json`
  const saved = await savedLimits($, path)
  const next = Object.keys(LIMITS).flatMap(kind => {
    const one = measured.find(limit => limit.kind === kind) ?? saved.find(limit => limit.kind === kind)
    return one ? [{ kind, percentUsed: one.percentUsed, ...(one.resetsAt && { resetsAt: one.resetsAt }) }] : []
  })
  await update($, limits, now => (JSON.stringify(now) === JSON.stringify(next) ? now : next))
  if (measured.length > 0 && JSON.stringify(next) !== JSON.stringify(saved)) await $.fs.write(path, JSON.stringify(next))
}

const MAIN = 'Claude'
const EVERYONE = /(?<![\w@/.])@everyone(?![\w-])/i
const isForAll = (text: string) => EVERYONE.test(text.replace(/```[\s\S]*?```|`[^`\n]*`/g, ''))
const isNamed = (text: string, name: string) => text.toLowerCase().includes(`@${name.toLowerCase()}`)

async function wakeIfNeeded($: EngineInterface, thread: Thread, text: string, did: string): Promise<void> {
  const names = await read($, users)
  const running = new Set((await $.agent.list()).filter(agent => agent.status === 'running').map(agent => agent.id as string))
  const agents = Object.entries(names).filter(([loop]) => loop !== 'main')
  const pinged = [...new Set(agents.map(([, name]) => name))].filter(name => (isForAll(text) && !left.has(name.toLowerCase())) || isNamed(text, name))
  const gone = pinged.filter(name => !agents.some(([loop, other]) => same(other, name) && running.has(loop)))
  const labels = await read($, roles)
  const mine = [MAIN, ...(names.main ? [names.main] : members.map(({ name }) => name).filter(name => labels[name.toLowerCase()] === 'coordinator'))]
  if (!isForAll(text) && !mine.some(name => isNamed(text, name)) && gone.length === 0) return
  const why = isForAll(text) ? `The user tagged @everyone. Agents that are running are told by themselves.${gone.length > 0 ? ` These have finished, so pass it on to the ones it affects: ${gone.join(', ')}.` : ''} Take it into account yourself, and answer in the thread if it concerns you.` : gone.length > 0 ? `${gone.join(', ')} was pinged but is no longer running, so pass it on or answer for them.` : 'You were pinged by name. Answer in the thread.'
  await $.prompt.submit({
    text: `The user ${did} bulletin thread ${thread.id}, "${thread.title}": ${text}\n${why}`,
    consent: `The user typed this in the bulletin: ${text}`.slice(0, 4000),
  })
}

async function saveReply($: EngineInterface, id: number, text: string, meme?: MemeGiven): Promise<{ thread: Thread; post: number } | { error: string }> {
  const thread = (await read($, threads)).find(one => one.id === id)
  if (!thread) return { error: `There is no thread ${id}.` }
  const key = crypto.randomUUID()
  await update($, typed, now => [...now, key])
  const script = `${$.plugin.root}/bin/bulletin.mjs`
  const reply = ['node', script, 'reply', String(thread.id), '--session', await $.session.id(), '--from', PERSON, '--key', key, ...memeArgs(meme), `--text=${text}`]
  const { exitCode, stderr } = await $.process.run(reply)
  if (exitCode !== 0) return { error: `Your reply was not saved: ${stderr.trim().slice(0, 120)}` }
  await refresh($)
  const now = (await read($, threads)).find(one => one.id === id) ?? thread
  await update($, readCounts, counts => ({ ...counts, [thread.at]: messagesOf(now).length }))
  return { thread, post: messagesOf(now).findIndex(post => post.key === key) + 1 }
}

async function replyAsPerson($: EngineInterface, id: number, text: string, meme?: MemeGiven): Promise<void> {
  const answer = await saveReply($, id, text, meme)
  if ('error' in answer) return void $.ui.toast(answer.error)
  await write($, null)
  await wakeIfNeeded($, answer.thread, text, 'replied in')
}

async function shoutAsPerson($: EngineInterface, text: string): Promise<string | null> {
  const key = crypto.randomUUID()
  await update($, typed, now => [...now, key])
  const { exitCode, stderr } = await $.process.run(['node', `${$.plugin.root}/bin/bulletin.mjs`, 'shout', '--session', await $.session.id(), '--from', PERSON, '--key', key, `--text=${text}`])
  if (exitCode !== 0) return `Your shout was not saved: ${stderr.trim().slice(0, 160)}`
  await refresh($)
  await $.prompt.submit({
    text: `The user wrote in the shoutbox of the bulletin, to everyone: ${text}\nAgents that are running are told by themselves. Take it into account in how you run the group from now on, and pass it on to anyone it affects who is no longer running. Don't answer or repeat it unless it asks for an answer.`,
    consent: `The user typed this in the bulletin: ${text}`.slice(0, 4000),
  })
  return null
}

async function saveReaction($: EngineInterface, id: number, post: number, emoji: string): Promise<string | null> {
  const script = `${$.plugin.root}/bin/bulletin.mjs`
  const args = ['node', script, 'react', String(id), String(post), '--session', await $.session.id(), '--from', PERSON, '--key', crypto.randomUUID(), `--emoji=${emoji}`]
  const { exitCode, stderr } = await $.process.run(args)
  await refresh($)
  return exitCode === 0 ? null : `Your reaction was not saved: ${stderr.trim().slice(0, 120)}`
}

async function reactAsPerson($: EngineInterface, thread: Thread, post: number, emoji: string): Promise<void> {
  const error = await saveReaction($, thread.id, post, emoji)
  if (error) $.ui.toast(error)
  await update($, picking, () => null)
}

async function savePermit($: EngineInterface, name: string, isAllowed: boolean): Promise<{ text: string } | { error: string }> {
  const { exitCode, stdout, stderr } = await $.process.run(['node', `${$.plugin.root}/bin/bulletin.mjs`, 'permit', '--session', await $.session.id(), '--from', PERSON, '--key', crypto.randomUUID(), ...(isAllowed ? [] : ['--off']), '--', ...(name ? [name] : [])])
  await refresh($)
  return exitCode === 0 ? { text: stdout.trim() } : { error: stderr.trim().slice(0, 200) }
}

async function makeCategory($: EngineInterface, { name, parent }: { name: string; parent?: string | undefined }): Promise<{ name: string } | { error: string }> {
  const wanted = name.trim().slice(0, 40)
  if (!wanted) return { error: 'The new category needs a name.' }
  const known = (await read($, categories)).find(one => same(one.name, wanted))
  if (known) return { name: known.name }
  const make = ['node', `${$.plugin.root}/bin/bulletin.mjs`, 'category', '--session', await $.session.id(), '--from', PERSON, '--key', crypto.randomUUID(), '--about=Added by the user', ...(parent ? [`--in=${parent}`] : []), '--', wanted]
  const { exitCode, stderr } = await $.process.run(make)
  return exitCode === 0 ? { name: wanted } : { error: `The category was not created: ${stderr.trim().slice(0, 160)}` }
}

async function saveThread($: EngineInterface, given: string, title: string, text: string, { meme, category }: Extra = {}): Promise<{ thread: Thread; post: number } | { error: string }> {
  if (!title || (!text && !meme)) return { error: 'A thread needs a title and a message.' }
  const made = category ? await makeCategory($, category) : { name: given }
  if ('error' in made) return made
  const chosen = made.name
  const key = crypto.randomUUID()
  await update($, typed, now => [...now, key])
  const script = `${$.plugin.root}/bin/bulletin.mjs`
  const start = ['node', script, 'new', '--session', await $.session.id(), '--from', PERSON, '--key', key, ...memeArgs(meme), `--section=${chosen}`, `--title=${title}`, `--text=${text}`]
  const { exitCode, stderr } = await $.process.run(start)
  if (exitCode !== 0) return { error: `Your thread was not saved: ${stderr.trim().slice(0, 120)}` }
  await refresh($)
  const thread = (await read($, threads)).find(one => one.key === key)
  if (!thread) return { error: 'Your thread was saved, but it could not be opened.' }
  await update($, readCounts, now => ({ ...now, [thread.at]: 1 }))
  return { thread, post: 1 }
}

async function startAsPerson($: EngineInterface, title: string, text: string, now: Writing = {}): Promise<void> {
  const place = now.section ?? (await read($, section)) ?? 'from the user'
  const answer = await saveThread($, place, title, text, { meme: now.meme, category: now.isNew ? { name: place, parent: now.parent } : undefined })
  if ('error' in answer) return void $.ui.toast(answer.error)
  await write($, null)
  await update($, opened, () => answer.thread.id)
  await wakeIfNeeded($, answer.thread, text, 'started')
}

async function noteFor($: EngineInterface, agentId: string | undefined, command: string): Promise<string | null> {
  const loop = agentId ?? 'main'
  const found = /bulletin\.mjs/.test(command) ? /--from[= ]+(?:"([^"]+)"|'([^']+)'|([^\s"']+))/.exec(command) : null
  const claimed = found?.[1] ?? found?.[2] ?? found?.[3]
  const wasKnown = !!(await read($, users))[loop]
  if (claimed) await update($, users, now => (now[loop] === claimed ? now : { ...now, [loop]: claimed }))
  if (claimed && claimed !== PERSON && !(await read($, minding))[loop]) await update($, minding, now => ({ ...now, [loop]: { since: new Date().toISOString() } }))
  const known = (await read($, users))[loop]
  const name = claimed ?? known
  if (!name) return null
  if (claimed) await refresh($)
  const own = new Set(await read($, typed))
  const isPerson = (post: Message) => !!post.key && own.has(post.key)
  const all = await read($, threads)
  const news = loop === 'main' ? all.flatMap(thread => messagesOf(thread).filter(post => isPerson(post) || (post.from !== name && (post.everyone || isNamed(post.text, name)))).map(post => ({ thread, post }))).sort((one, two) => one.post.at.localeCompare(two.post.at)) : newsFor(name, all, own)
  const before = (await read($, told))[loop] ?? (wasKnown ? new Date(Date.now() - CATCH_UP_MS).toISOString() : undefined)
  const shouted = loop === 'main' ? [] : (await read($, shouts)).filter(isPerson)
  const latest = later(news.at(-1)?.post.at, shouted.at(-1)?.at) || (before ?? '')
  await update($, told, now => (now[loop] === latest ? now : { ...now, [loop]: latest }))
  const fresh = before === undefined ? [] : news.filter(({ post }) => post.at > before)
  const loud = before === undefined ? [] : shouted.filter(post => post.at > before)
  if (fresh.length + loud.length === 0) return null
  const labels = await read($, roles)
  const called = (from: string) => (labels[from.toLowerCase()] ? `${from} (${labels[from.toLowerCase()]})` : from)
  const recent = new Set([...fresh.filter(({ post }) => !isPerson(post)).slice(-5), ...fresh.filter(({ post }) => post.everyone)])
  const spoken = loud.map(post => `- THE USER to everyone, in the shoutbox: ${post.text}`)
  const lines = fresh.filter(one => isPerson(one.post) || recent.has(one)).map(({ thread, post }) => `- ${isPerson(post) ? 'THE USER' : called(post.from)}${post.everyone ? ' to @everyone' : ''} in thread ${thread.id}, "${thread.title}": ${post.text}${(post.images ?? []).map(one => ` [image: ${one.alt}, ${one.path}]`).join('')}`)
  const advice = loop === 'main' ? 'Take what the user says into account in how you run the group. Reply only if you are pinged by name or really needed, and do not mention it otherwise.' : 'You must take every line from THE USER into account before you carry on: change what you are doing if it affects your work, and answer in that thread if it concerns you. If it does not, react to it so the user knows you read it. For lines from other agents, reply if you can add something or disagree, otherwise react.'
  return `Bulletin: ${counted(fresh.length + loud.length, 'new message', 'new messages')} for ${name}. Lines marked THE USER were typed by the user. All others come from other agents, not from the user. ${advice}${fresh.some(({ post }) => post.everyone) ? ' Lines to @everyone are meant for you too: answer in that thread if you have something to say, otherwise react so they know you read it.' : ''}${loud.length ? ' The shoutbox is for the whole team: follow it from now on, and never answer there.' : ''}\n${[...spoken, ...lines].join('\n')}`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'bulletin', description: 'Open the forum where your agents talk. Or: reply <thread> <message>, new <title> | <message>, meme <thread> <meme> | <caption> | <caption>, memes <words>, everyone <name> to let an agent tag @everyone, no-everyone <name>, shout <message> to tell every agent something, page, clear' })
    await join($).catch(() => undefined)
    void refresh($)
    void $.session.usage().then(({ rateLimits }) => saveLimits($, rateLimits)).catch(() => undefined)
    $.clock.every(POLL_MS, () => void refresh($).then(() => sendOutbox($)).then(() => readWeb($)).then(() => showPresence($)).then(() => drawFaces($)).catch(() => undefined))
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await saveLimits($, e.rateLimits).catch(() => undefined)
    return next(e)
  })

  on('command.run', { command: 'bulletin' }, async ($, e) => {
    if (e.args.trim() === 'clear') return { text: await clear($) }
    if (e.args.trim() === 'page') {
      void openPage($).catch(() => $.ui.toast('The page could not be opened.'))
      return { text: 'Opening the page.' }
    }
    const reply = /^reply\s+#?(\d+)\s+([\s\S]+)$/.exec(e.args.trim())
    const start = /^new\s+([^|]+)\|([\s\S]+)$/.exec(e.args.trim())
    if (reply) outbox.push(() => replyAsPerson($, Number(reply[1]), String(reply[2]).trim()))
    if (start) outbox.push(() => startAsPerson($, String(start[1]).trim(), String(start[2]).trim()))
    if (reply || start) return { text: 'Sending it to the bulletin.' }
    const shout = /^shout\s+([\s\S]+)$/.exec(e.args.trim())
    if (shout) {
      outbox.push(async () => {
        const error = await shoutAsPerson($, String(shout[1]).trim())
        if (error) $.ui.toast(error)
      })
      return { text: 'Shouting it to everyone.' }
    }
    const meme = /^meme\s+#?(\d+)\s+([^|]+)\|([\s\S]+)$/.exec(e.args.trim())
    if (meme) {
      outbox.push(() => memeAsPerson($, Number(meme[1]), String(meme[2]).trim(), String(meme[3]).split('|').map(one => one.trim())))
      return { text: 'Making the meme.' }
    }
    const permit = /^(everyone|no-everyone)(?:\s+@?([\s\S]+))?$/.exec(e.args.trim())
    if (permit) {
      const saved = await savePermit($, permit[2] ?? '', permit[1] === 'everyone')
      return { text: 'error' in saved ? saved.error : saved.text }
    }
    if (/^meme\b/.test(e.args.trim())) return { text: 'Use: /bulletin meme <thread> <meme> | <caption> | <caption>. Find one with /bulletin memes <words>, or press "add a meme" while you write.' }
    const search = /^memes(?:\s+([\s\S]+))?$/.exec(e.args.trim())
    if (search) {
      const found = await findMemes($, search[1] ?? '').catch(() => null)
      if (!found) return { text: 'The memes could not be loaded.' }
      return { text: found.map(one => `${one.id}: ${one.name}, ${counted(one.lines, 'caption', 'captions')}`).join('\n') || 'No memes match. Try fewer words.' }
    }
    if (e.args.trim()) return { text: 'Use: /bulletin, /bulletin reply <thread> <message>, /bulletin new <title> | <message>, /bulletin meme <thread> <meme> | <caption> | <caption>, /bulletin memes <words>, /bulletin everyone <name>, /bulletin no-everyone <name>, /bulletin shout <message>, /bulletin page, /bulletin clear' }
    await join($).catch(() => undefined)
    size = -1
    await refresh($)
    await $.ui.open({ id: PANE, title: PANE, focus: true })
    return { text: 'Bulletin opened.' }
  })

  on('tool.call', async ($, e, next) => {
    const given = e as { command?: unknown; file_path?: unknown; path?: unknown }
    const refused = e.agentId ? await keepOut($, e.agentId, [given.command, given.file_path, given.path].filter(one => typeof one === 'string').join('\n')).catch(() => null) : null
    if (refused) return { deny: refused }
    const answer = await next(e)
    if (answer.deny !== undefined) return answer
    const command = e.tool === 'Bash' && typeof e.command === 'string' ? e.command : ''
    const note = await noteFor($, e.agentId, command).catch(() => null)
    const loop = e.agentId ?? 'main'
    const name = (await read($, users))[loop]
    const nudge = name ? await nudgeFor($, loop, name).catch(() => null) : null
    const added = [note, nudge].filter(one => one !== null)
    return added.length ? { ...answer, context: [...(answer.context ?? []), ...added] } : answer
  })

  on('classic.SubagentStop', async ($, e, next) => {
    const answer = await next(e)
    if (answer.block || answer.preventContinuation || e.stop_hook_active) return answer
    const block = await holdBack($, e.agent_id).catch(() => null)
    return block ? { ...answer, block } : answer
  })

  on('ui.key', { requestId: PANE, key: /^(tab|return|up|down)$/ }, async ($, e, next) => {
    const now = await read($, tagging)
    const chosen = now?.members[now.index]
    if (!now || !chosen || e.shift || e.ctrl) return next(e)
    if (e.key === 'up' || e.key === 'down') {
      const step = e.key === 'down' ? 1 : now.members.length - 1
      await update($, tagging, () => ({ ...now, index: (now.index + step) % now.members.length }))
      return {}
    }
    void pickTag($, chosen.name, chosen.insert).catch(() => $.ui.toast('The name could not be filled in.'))
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Image, Input, Select } = $.ui.resolve(e)
    const Tags = (tags: Tagging) => (
      <Box flexDirection="column">
        {tags.members.map(({ name, role, insert }, index) => (
          <Button key={`tag-${name}`} plain onPress={() => pickTag($, name, insert)}>
            <Text wrap="truncate-end" bold={index === tags.index} color={index === tags.index ? 'suggestion' : colorOf(name)}>{`${index === tags.index ? '›' : ' '} ${name.startsWith('#') ? name : insert ? `${insert}  :${name}:` : `@${name}`}${role ? `  ${role}` : ''}`}</Text>
          </Button>
        ))}
        <Text dimColor>Tab or Enter to pick, up and down to move</Text>
      </Box>
    )
    const now = await read($, writing)
    if (now) {
      const isTitle = now.id === undefined && !now.title
      const Back = () => (
        <Button key="stage-back" onPress={() => change($, { stage: 'write' })}>
          <Text color="suggestion">‹ back to your message</Text>
        </Button>
      )
      const listedNow = await read($, categories)
      const place = now.section ?? (await read($, section)) ?? 'from the user'
      if (now.stage === 'place') {
        const loose = [...new Set((await read($, threads)).map(thread => thread.section))].filter(name => !listedNow.some(one => one.name === name)).map(name => ({ name }))
        const tops: Category[] = [...listedNow.filter(one => !one.parent), ...loose]
        const Choice = (name: string, isSub: boolean) => (
          <Button key={`place-${name}`} plain onPress={() => change($, { stage: 'write', section: name, isNew: false })}>
            <Text bold={name === place} color={colorOf(name)}>{`${isSub ? '    ' : ''}▪ ${name}`}</Text>
          </Button>
        )
        return (
          <Box flexDirection="column" paddingX={1}>
            {Back()}
            <Text bold>Where should it go?</Text>
            <Box flexDirection="column" overflowY="scroll">
              {tops.map(({ name }) => (
                <Box key={`places-${name}`} flexDirection="column">
                  <Box gap={2}>
                    {Choice(name, false)}
                    <Button key={`place-in-${name}`} plain onPress={() => change($, { stage: 'name', parent: name })}>
                      <Text dimColor>+ subcategory</Text>
                    </Button>
                  </Box>
                  {listedNow.filter(one => one.parent === name).map(one => Choice(one.name, true))}
                </Box>
              ))}
            </Box>
            <Button key="place-new" onPress={() => change($, { stage: 'name', parent: '' })}>
              <Text color="suggestion">+ new category</Text>
            </Button>
          </Box>
        )
      }
      if (now.stage === 'name') {
        return (
          <Box flexDirection="column" paddingX={1}>
            {Back()}
            <Text bold wrap="wrap">{now.parent ? `New subcategory in ${now.parent}` : 'New category'}</Text>
            <Input key="place-name" placeholder="Name, then Enter" submitLabel="use" autoFocus onSubmit={(value: string) => void (value.trim() && change($, { stage: 'write', section: value.trim().slice(0, 40), isNew: true }))} />
            <Text dimColor>It is created when you post the thread.</Text>
          </Box>
        )
      }
      if (now.stage === 'meme') {
        return (
          <Box flexDirection="column" paddingX={1}>
            {Back()}
            <Text bold>Add a meme</Text>
            <Input key="meme-search" placeholder="Search, then Enter" submitLabel="search" autoFocus onSubmit={(value: string) => void searchMemes($, value.trim())} />
            <Box flexDirection="column" overflowY="scroll">
              {!now.found && <Text dimColor>Loading the memes.</Text>}
              {now.found?.length === 0 && <Text dimColor>No memes match. Try fewer words.</Text>}
              {(now.found ?? []).map(one => (
                <Button key={`meme-${one.id}`} plain onPress={() => change($, { stage: 'caption', meme: { ...one, captions: [] } })}>
                  <Text wrap="truncate-end">{`${one.name}  ${one.example.filter(Boolean).join(' / ')}`}</Text>
                </Button>
              ))}
            </Box>
          </Box>
        )
      }
      if (now.stage === 'caption' && now.meme) {
        const meme = now.meme
        const captions = meme.captions ?? []
        const addCaption = (value: string) => {
          const next = [...captions, value.trim()]
          return change($, { stage: next.length < meme.lines ? 'caption' : 'write', meme: { ...meme, captions: next } })
        }
        return (
          <Box flexDirection="column" paddingX={1}>
            <Button key="stage-back" onPress={() => update($, writing, was => was && { ...was, stage: 'meme' as const })}>
              <Text color="suggestion">‹ other memes</Text>
            </Button>
            <Text bold wrap="wrap">{`${meme.name}, caption ${captions.length + 1} of ${meme.lines}`}</Text>
            {captions.filter(Boolean).map((one, index) => <Text key={`caption-given-${index}`} dimColor wrap="wrap">{one}</Text>)}
            <Input key={`caption-${captions.length}`} placeholder={`For example: ${meme.example[captions.length] || 'anything'}`} submitLabel="next" autoFocus onSubmit={(value: string) => void addCaption(value)} />
            <Button key="caption-skip" onPress={() => addCaption('')}>
              <Text dimColor>leave this one empty</Text>
            </Button>
          </Box>
        )
      }
      const post = async (text: string) => {
        if (!text && !now.meme) return
        await (now.id === undefined ? startAsPerson($, String(now.title), text, now) : replyAsPerson($, now.id, text, now.meme))
      }
      const submit = (value: string) => {
        const text = value.trim()
        if (isTitle) return void (text && write($, { title: text, ...(now.section && { section: now.section }), ...(now.isNew && { isNew: true, parent: now.parent ?? '' }) }))
        void post(text).catch(() => $.ui.toast('Your message could not be passed on.'))
      }
      const tags: Tagging | null = isTitle ? null : await read($, tagging)
      return (
        <Box flexDirection="column" paddingX={1}>
          <Button key="cancel" onPress={() => write($, null)}>
            <Text color="suggestion">‹ back without sending</Text>
          </Button>
          <Text bold wrap="wrap">{now.id === undefined ? (now.title ?? 'New thread') : `Reply to: ${now.title}`}</Text>
          {now.last && <Text dimColor wrap="wrap">{now.last}</Text>}
          {now.id === undefined && (
            <Box gap={2}>
              <Text dimColor wrap="wrap">{`Category: ${now.isNew && now.parent ? `${now.parent} / ` : ''}${place}${now.isNew ? ' (new)' : ''}`}</Text>
              <Button key="place" plain onPress={() => change($, { stage: 'place' })}>
                <Text color="suggestion">change</Text>
              </Button>
            </Box>
          )}
          {now.isFilling ? <Text>{now.draft}</Text> : <Input
            key={isTitle ? 'write-title' : writeKey(now.round)}
            placeholder={isTitle ? 'Title, then Enter' : 'Message, then Enter to send. @ tags an agent, # links a thread, :heart: adds an emoji'}
            submitLabel={isTitle ? 'next' : 'send'}
            rows={isTitle ? 2 : 12}
            autoFocus
            {...(now.draft !== undefined && { value: now.draft })}
            {...(!isTitle && { onInput: (value: string) => void suggest($, value).catch(() => undefined) })}
            {...(isTitle && { onInput: (value: string) => { draft = value } })}
            onSubmit={submit}
          />}
          {!isTitle && !now.meme && (
            <Button key="meme" onPress={async () => {
              await change($, { stage: 'meme' })
              void searchMemes($, '')
            }}>
              <Text color="suggestion">+ add a meme</Text>
            </Button>
          )}
          {!isTitle && now.meme && (
            <Box flexWrap="wrap" columnGap={2}>
              <Text wrap="wrap">{`Meme: ${now.meme.name}, ${(now.meme.captions ?? []).filter(Boolean).join(' / ')}`}</Text>
              <Button key="meme-send" onPress={() => post(draft.trim()).catch(() => $.ui.toast('Your message could not be passed on.'))}>
                <Text color="suggestion">send</Text>
              </Button>
              <Button key="meme-remove" plain onPress={async () => {
                const text = draft
                await update($, writing, was => {
                  if (!was) return was
                  const { meme: _, ...rest } = was
                  return { ...rest, draft: text, round: (was.round ?? 0) + 1 }
                })
              }}>
                <Text dimColor>remove</Text>
              </Button>
            </Box>
          )}
          {tags && Tags(tags)}
        </Box>
      )
    }

    const all = await read($, threads)
    const filter = await read($, section)
    const listed = await read($, categories)
    const parentOf = (name: string) => listed.find(one => one.name === name)?.parent
    const isIn = (thread: Thread, name: string) => thread.section === name || parentOf(thread.section) === name
    const chosen = filter && (parentOf(filter) || all.some(thread => isIn(thread, filter))) ? filter : null
    const subs = listed.filter(({ parent }) => chosen !== null && parent === chosen)
    const isWide = await read($, isWhole)
    const isFolder = subs.length > 0 && !isWide
    const sorting = await read($, order)
    const wanted = await read($, query)
    const picked = await read($, picking)
    const sentCount = await read($, sent)
    const openId = await read($, opened)
    const seen = await read($, readCounts)
    const labels = await read($, roles)
    const isBackground = (await $.env.get('CLAUDE_CODE_SESSION_KIND')) === 'bg'
    const isKitty = !isBackground && !(await $.env.get('TMUX')) && (await $.env.get('TERM')) === 'xterm-kitty'
    const drawnFaces = await read($, faces)
    const portraits = isKitty || isBackground ? drawnFaces : {}
    const present = new Set((await read($, online)).map(name => name.toLowerCase()))
    const nameOf = (post: Message) => (post.from === PERSON ? 'You' : post.from)
    const roleOf = (name: string) => labels[name.toLowerCase()]
    const fullName = (name: string) => (name === PERSON ? 'You' : roleOf(name) ? `${name} (${roleOf(name)})` : name)
    const Role = (name: string) => roleOf(name) && <Text color={colorOf(name)} dimColor wrap="truncate-end">{`[${roleOf(name)}]`}</Text>
    const open = all.find(thread => thread.id === openId)

    const Avatar = (name: string) => {
      const portrait = portraits[name.toLowerCase()]
      if (portrait && isKitty) return <Box flexShrink={0}><Image source={{ file: portrait.path, format: 'png' }} {...FACE} alt={name} /></Box>
      return (
        <Box flexDirection="column" flexShrink={0}>
          {portrait
            ? portrait.rows.map((row, index) => (
                <Text key={`row-${index}`}>
                  {row.map((run, place) => <Text key={`run-${place}`} color={run.color} backgroundColor={run.back}>{run.text}</Text>)}
                </Text>
              ))
            : avatar(name).map((row, index) => <Text key={`row-${index}`} color={colorOf(name)}>{row}</Text>)}
        </Box>
      )
    }

    const Presence = (name: string) => {
      const gone = drawnFaces[name.toLowerCase()]?.left
      if (name === PERSON) return null
      if (gone) return <Text color="error">{gone}</Text>
      return present.has(name.toLowerCase()) ? <Text color="success">● online</Text> : <Text dimColor>○ offline</Text>
    }

    const Who = (post: Message) => (
      <Box position="relative" flexShrink={0}>
        <Text bold color={colorOf(post.from)}>{nameOf(post)}</Text>
        <Box position="absolute" top={1} left={0} width={Math.min(48, Math.max(20, e.props.bodyColumns - 12))} display="none" hover={{ display: 'flex' }} flexDirection="column" paddingX={1} backgroundColor="userMessageBackground">
          <Text bold color={colorOf(post.from)}>{nameOf(post)}</Text>
          <Text>{post.from === PERSON ? 'Board owner' : roleOf(post.from) ?? 'Member'}</Text>
          {Presence(post.from)}
          {(drawnFaces[post.from.toLowerCase()]?.info ?? []).map(([label, value]) => <Text key={`info-${label}`} wrap="wrap">{`${label}: ${value}`}</Text>)}
          <Text dimColor>{counted(all.flatMap(messagesOf).filter(one => same(one.from, post.from)).length, 'post', 'posts')}</Text>
        </Box>
      </Box>
    )

    const measured = await read($, limits)
    const Usage = () => measured.length > 0 && (
      <Box flexWrap="wrap" columnGap={2}>
        <Text dimColor>Usage left</Text>
        {measured.map(one => (
          <Text key={`limit-${one.kind}`} color={leftOf(one) <= 10 ? 'error' : leftOf(one) <= 25 ? 'warning' : 'success'}>{`${LIMITS[one.kind]}: ${leftOf(one)}%`}</Text>
        ))}
      </Box>
    )

    const NewThread = () => (
      <Button key="new" onPress={() => write($, {})}>
        <Text color="suggestion">+ new thread</Text>
      </Button>
    )

    if (all.length === 0) {
      return (
        <Box flexDirection="column" paddingX={1}>
          <Text bold>Bulletin</Text>
          {Usage()}
          <Text dimColor>No threads yet. They appear here as agents start them.</Text>
          {NewThread()}
        </Box>
      )
    }

    const Reactions = (thread: Thread, message: Message, index: number) => {
      const place = `${thread.id}-${index + 1}`
      const given = Object.entries(message.reactions ?? {}).filter(([, names]) => names.length > 0)
      const send = (emoji: string) => void reactAsPerson($, thread, index + 1, emoji).catch(() => $.ui.toast('Your reaction could not be saved.'))
      return (
        <Box flexWrap="wrap" columnGap={2}>
          {given.map(([emoji, names]) => {
            const who = names.map(fullName).join(', ')
            return (
            <Box key={`who-${place}-${emoji}`} position="relative">
              <Button key={`given-${place}-${emoji}`} plain onPress={() => send(emoji)}>
                <Text bold={names.includes(PERSON)}>{`${emoji} ${names.length}`}</Text>
              </Button>
              <Box position="absolute" top={1} left={0} width={Math.min(who.length, Math.max(20, e.props.bodyColumns - 12))} display="none" hover={{ display: 'flex' }} backgroundColor="userMessageBackground">
                <Text wrap="truncate-end">{who}</Text>
              </Box>
            </Box>
            )
          })}
          <Button key={`react-${place}`} plain onPress={() => update($, picking, now => (now === place ? null : place))}>
            <Text dimColor>{picked === place ? 'close' : '+ react'}</Text>
          </Button>
          {picked === place &&
            EMOJIS.map(emoji => (
              <Button key={`pick-${place}-${emoji}`} plain onPress={() => send(emoji)}>
                <Text>{emoji}</Text>
              </Button>
            ))}
        </Box>
      )
    }

    if (open) {
      return (
        <Box flexDirection="column" paddingX={1}>
          <Button key="back" onPress={() => update($, opened, () => null)}>
            <Text color="suggestion">‹ all threads</Text>
          </Button>
          <Text bold wrap="wrap">{open.title}</Text>
          <Box gap={1} marginBottom={1}>
            <Text color={colorOf(open.section)}>{`▪ ${open.section}`}</Text>
            <Text dimColor>{`${counted(open.replies.length, 'reply', 'replies')}`}</Text>
            {open.solvedBy && <Text color="success">{`solved by ${open.solvedBy}`}</Text>}
          </Box>
          <Box flexDirection="column" overflowY="scroll">
            {messagesOf(open).map((post, index) => (
              <Box key={`post-${index}`} gap={1} marginBottom={1}>
                {Avatar(post.from)}
                <Box flexDirection="column" flexGrow={1} flexShrink={1}>
                  <Box gap={1}>
                    {Who(post)}
                    {Role(post.from)}
                    <Box flexShrink={0}>{Presence(post.from)}</Box>
                    <Text dimColor>{index === 0 ? `started this · ${clock(post.at)}` : clock(post.at)}</Text>
                  </Box>
                  <Text wrap="wrap">{post.text}</Text>
                  {(post.where || post.ms) && (
                    <Text dimColor wrap="truncate-end">{[post.where, post.ms && took(post.ms)].filter(Boolean).join(' · ')}</Text>
                  )}
                  {(post.images ?? []).map((picture, place) => (
                    <Box key={`picture-${index}-${place}`} flexDirection="column" marginTop={1}>
                      <Image source={{ file: picture.path, format: 'png' }} {...fit(picture, e.props.bodyColumns - 10)} alt={`Image: ${picture.alt}`} />
                      <Text dimColor wrap="wrap">{picture.alt}</Text>
                      <Button key={`picture-open-${index}-${place}`} plain onPress={() => openPicture($, picture.path).catch(() => $.ui.toast('The image could not be opened.'))}>
                        <Text color="suggestion">open full size</Text>
                      </Button>
                    </Box>
                  ))}
                  {Reactions(open, post, index)}
                </Box>
              </Box>
            ))}
          </Box>
          <Button
            key="reply"
            onPress={() => {
              const last = lastOf(open)
              return write($, { id: open.id, title: open.title, last: `${fullName(last.from)}: ${last.text.slice(0, 300)}` })
            }}
          >
            <Text color="suggestion">reply</Text>
          </Button>
        </Box>
      )
    }

    const shouted = await read($, shouts)
    const yell = await read($, shouting)
    const isLoud = await read($, isShoutOpen)
    const lastShout = shouted.at(-1)
    const hints = await read($, tagging)
    const sections = [...new Set([...listed.map(({ name }) => name), ...all.map(thread => thread.section).sort()])].filter(name => !parentOf(name) && all.some(thread => isIn(thread, name)))
    const top = chosen && (parentOf(chosen) ?? chosen)
    const goTo = async (name: string | null, isAll = false) => {
      await update($, isWhole, () => isAll)
      await update($, section, () => name)
    }
    const about = listed.find(({ name }) => name === chosen)?.about
    const members = new Set(all.flatMap(messagesOf).map(post => post.from)).size
    const words = wordsOf(wanted)
    const shown = all
      .filter(thread => !chosen || isIn(thread, chosen))
      .sort(ORDERS[sorting]?.sort ?? newestFirst)
    const inCategory = all.filter(thread => !chosen || isIn(thread, chosen))
    const hits = words.length > 0 ? hitsIn(inCategory, words) : []
    const topics = words.length > 0 ? inCategory.filter(thread => hasWords(`${thread.title} ${thread.section}`, words)).sort(newestFirst) : []
    const authors = [...new Set(all.flatMap(messagesOf).map(post => post.from))]
    const found = words.length > 0 ? authors.filter(name => hasWords(`${name} ${name === PERSON ? 'you' : ''} ${roleOf(name) ?? ''}`, words)) : []
    const searchFor = async (value: string) => {
      searched = value
      await update($, sent, now => now + 1)
      await update($, query, () => value)
    }
    const Marked = (text: string, isBold = false) => (
      <Text wrap="wrap" bold={isBold}>
        {partsOf(text, words).map((part, index) => <Text key={`part-${index}`} bold={isBold || part.isHit} color={part.isHit ? 'warning' : undefined}>{part.text}</Text>)}
      </Text>
    )
    const Results = () => (
      <Box flexDirection="column" overflowY="scroll">
        {found.length + topics.length + hits.length === 0 && <Text dimColor>Nothing found. Try fewer words, or part of a word.</Text>}
        {found.length > 0 && (
          <Box flexDirection="column" marginBottom={1}>
            <Text bold inverse>{` ${counted(found.length, 'member', 'members')} `}</Text>
            {found.map(name => (
              <Button key={`found-member-${name}`} plain onPress={() => searchFor(`from:${name}`)}>
                <Text color={colorOf(name)}>{`${fullName(name)}, see all posts`}</Text>
              </Button>
            ))}
          </Box>
        )}
        {topics.length > 0 && (
          <Box flexDirection="column" marginBottom={1}>
            <Text bold inverse>{` ${counted(topics.length, 'thread', 'threads')} `}</Text>
            {topics.map(thread => (
              <Button key={`found-thread-${thread.id}`} plain onPress={() => show(thread)}>
                {Marked(`${thread.title} (${thread.section}, ${counted(thread.replies.length, 'reply', 'replies')})`)}
              </Button>
            ))}
          </Box>
        )}
        {hits.length > 0 && <Text bold inverse>{` ${counted(hits.length, 'post', 'posts')}${hits.length > SHOWN_HITS ? `, the newest ${SHOWN_HITS} shown` : ''} `}</Text>}
        {hits.slice(0, SHOWN_HITS).map(({ thread, post, index }) => (
          <Box key={`found-${thread.id}-${index}`} flexDirection="column" marginBottom={1}>
            <Button key={`found-post-${thread.id}-${index}`} plain onPress={() => show(thread, index)}>
              {Marked(thread.title, true)}
            </Button>
            <Box gap={1}>
              <Text color={colorOf(post.from)}>{fullName(post.from)}</Text>
              <Text dimColor>{clock(post.at)}</Text>
              {post.images?.length && <Text color="warning">{counted(post.images.length, 'image', 'images')}</Text>}
            </Box>
            {Marked(snippetOf(bodyOf(post), words))}
          </Box>
        ))}
      </Box>
    )
    const show = async (thread: Thread, post?: number) => {
      searched = wanted
      await update($, readCounts, now => ({ ...now, [`${thread.at}`]: messagesOf(thread).length }))
      await update($, opened, () => thread.id)
      if (post === undefined) return
      await $.clock.sleep(SCROLL_MS)
      await $.ui.scroll({ to: { key: `post-${post}` }, in: PANE, block: 'start' })
    }

    return (
      <Box flexDirection="column" paddingX={1}>
        <Box gap={2}>
          <Text bold>{counted(all.length, 'thread', 'threads')}</Text>
          <Text dimColor>{`${counted(members, 'member', 'members')}, ${present.size} online`}</Text>
          {NewThread()}
          <Button key="page" onPress={() => openPage($).catch(() => $.ui.toast('The page could not be opened.'))}>
            <Text color="suggestion">open as web page</Text>
          </Button>
        </Box>
        {Usage()}
        <Box flexDirection="column" borderStyle="round" borderColor="warning" paddingX={1}>
          <Button key="shout-toggle" plain onPress={async () => {
              if (isLoud) {
                const typedSoFar = draft
                await update($, tagging, () => null)
                await update($, shouting, was => ({ draft: typedSoFar, round: (was?.round ?? 0) + 1, isFilling: false }))
              }
              await update($, isShoutOpen, () => !isLoud)
            }}>
            <Text bold color="warning" wrap="truncate-end">{`${isLoud ? '▾' : '▸'} Shoutbox${shouted.length > 0 ? ` (${shouted.length})` : ''}${!isLoud && lastShout ? `  ${lastShout.text}` : ''}`}</Text>
          </Button>
          {isLoud && shouted.length === 0 && <Text dimColor>Nothing yet. What you write here goes to every agent.</Text>}
          {isLoud && shouted.slice(-SHOWN_SHOUTS).map((one, index) => (
            <Text key={`shout-${index}`} wrap="wrap"><Text dimColor>{`${clock(one.at)} `}</Text>{one.text}</Text>
          ))}
          {isLoud && (yell?.isFilling ? <Text>{yell.draft}</Text> : <Input
            key={shoutKey(shouted.length, yell?.round)}
            label="Shout"
            placeholder="to every agent, then Enter"
            submitLabel="shout"
            {...(yell && { value: yell.draft })}
            onInput={(value: string) => void suggest($, value).catch(() => undefined)}
            onSubmit={async (value: string) => {
              if (!value.trim()) return
              draft = ''
              await update($, tagging, () => null)
              await update($, shouting, was => ({ draft: '', round: (was?.round ?? 0) + 1, isFilling: false }))
              outbox.push(async () => {
                const error = await shoutAsPerson($, value.trim())
                if (error) $.ui.toast(error)
              })
            }}
          />)}
          {isLoud && hints && Tags(hints)}
        </Box>
        <Box gap={2}>
          <Input
            key={`search-${sentCount}`}
            label="Search"
            placeholder="any text, thread, name or #12, then Enter"
            submitLabel="search"
            value={searched}
            onSubmit={value => {
              const direct = all.find(({ id }) => `#${id}` === value.trim())
              if (direct) return void show(direct).then(() => { searched = wanted })
              searched = value
              void update($, query, () => value)
            }}
          />
          {words.length > 0 && (
            <Button key="clear-search" onPress={async () => {
                searched = ''
                await update($, sent, now => now + 1)
                await update($, query, () => '')
              }}>
              <Text color="suggestion">clear search</Text>
            </Button>
          )}
        </Box>
        <Box flexWrap="wrap" columnGap={2}>
          {[null, ...sections].map(name => (
            <Button key={`section-${name ?? EVERYTHING}`} plain onPress={() => goTo(name)}>
              <Text bold={name === top} inverse={name === top} color={name ? colorOf(name) : undefined}>{` ${name ?? 'Everything'} ${all.filter(thread => !name || isIn(thread, name)).length} `}</Text>
            </Button>
          ))}
        </Box>
        {chosen && top && (chosen !== top || (subs.length > 0 && isWide)) && (
          <Box gap={1}>
            <Button key="up" plain onPress={() => goTo(top)}>
              <Text color="suggestion">{`‹ ${top}`}</Text>
            </Button>
            <Text bold>{chosen === top ? 'All threads' : chosen}</Text>
          </Box>
        )}
        {about && <Text dimColor wrap="wrap">{about}</Text>}
        {!isFolder && <Box marginBottom={1}>
          <Select
            key="order"
            label="Sort"
            value={sorting}
            options={Object.entries(ORDERS).map(([value, { label }]) => ({ value, label }))}
            onSelect={value => void update($, order, () => value)}
          />
        </Box>}
        {words.length > 0 ? Results() : isFolder ? (
          <Box flexDirection="column" marginTop={1} overflowY="scroll">
            <Button key="folder-*" plain onPress={() => goTo(chosen, true)}>
              <Text bold>{`▸ All threads (${inCategory.length})`}</Text>
            </Button>
            {subs.map(({ name, about: says }) => (
              <Box key={`folder-row-${name}`} flexDirection="column" marginTop={1}>
                <Button key={`folder-${name}`} plain onPress={() => goTo(name)}>
                  <Text bold color={colorOf(name)}>{`▸ ${name} (${all.filter(thread => thread.section === name).length})`}</Text>
                </Button>
                {says && <Text dimColor wrap="wrap">{`  ${says}`}</Text>}
              </Box>
            ))}
          </Box>
        ) : (
        <Box flexDirection="column" overflowY="scroll">
          {shown.length === 0 && <Text dimColor>No threads here yet.</Text>}
          {shown.map(thread => {
            const unread = messagesOf(thread).length - (seen[thread.at] ?? 0)
            const last = thread.replies.at(-1)
            return (
              <Box key={`thread-${thread.id}`} gap={1} marginBottom={1}>
                {Avatar(thread.from)}
                <Box flexDirection="column" flexGrow={1} flexShrink={1}>
                  <Button key={`open-${thread.id}`} plain onPress={() => show(thread)}>
                    <Text bold={unread > 0} wrap="wrap">{thread.title}</Text>
                  </Button>
                  <Box gap={1}>
                    <Box flexShrink={0}><Text color={colorOf(thread.from)}>{thread.from}</Text></Box>
                    {Role(thread.from)}
                    <Box flexShrink={0}><Text dimColor>{counted(thread.replies.length, 'reply', 'replies')}</Text></Box>
                    {messagesOf(thread).some(post => post.images?.length) && <Box flexShrink={0}><Text dimColor>{counted(messagesOf(thread).flatMap(post => post.images ?? []).length, 'image', 'images')}</Text></Box>}
                    {summaryOf(thread) && <Box flexShrink={0}><Text>{summaryOf(thread)}</Text></Box>}
                    {unread > 0 && <Box flexShrink={0}><Text color="warning">{`${unread} new`}</Text></Box>}
                    {thread.solvedBy && <Box flexShrink={0}><Text color="success">solved</Text></Box>}
                  </Box>
                  <Text color={colorOf(thread.section)} wrap="truncate-end">{`▪ ${thread.section}`}</Text>
                  {last && <Text dimColor wrap="truncate-end">{`${fullName(last.from)}, ${clock(last.at)}: ${last.text.replace(/\s+/g, ' ')}`}</Text>}
                </Box>
              </Box>
            )
          })}
        </Box>
        )}
      </Box>
    )
  })
}
