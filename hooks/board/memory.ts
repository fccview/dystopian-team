import type { EngineInterface } from 'claude-code'

import type { Minding } from '../../types'
import { live } from '../live'
import { same } from '../lib/names'
import { routinesIn, workOf } from '../lib/routines'
import { later } from '../lib/text'
import { readMinding, readUsers, updateMinding } from '../state'
import { refresh } from './board'
import { asPerson, outcomeOf, runBulletin, scriptPath } from './scripts'
import type { Outcome } from './scripts'

const NUDGE_MS = 15 * 60_000

const PRIVATE =
  /(?:forum-teams\/[^\s"'\/]+|bulletins)\/members(?:\/[0-9a-f-]{36})?(?:\/([^\s"'\/;|&)]+))?/g
const OTHERS = /bulletin\.mjs["']?\s+(?:mind\b|memory\s+(?!-)|skills?\b[^\n;|&]*\s--of\b)/
const OWN =
  /bulletin\.mjs["']?\s+(?:remember|forget|nothing|memory|skills?|skill-save|skill-drop)\b[^\n]*?--from[= ]+(?:"([^"]+)"|'([^']+)'|([^\s"'`;|&()<>]+))/g

const IS_PRIVATE =
  'The memory and skills of others are private. If you need to know something from them, ask in the forum with @User and say why. You can read your own with: memory --from <you>'

export type Mind = {
  act: 'edit' | 'drop' | 'skill' | 'skill-drop'
  name: string
  session?: string
  line?: string
  skill?: string
  about?: string
  text?: string
}

const lastMoment = (name: string, after = '') =>
  live.moments.filter(one => same(one.name, name) && one.at > after).at(-1)

export async function nudgeFor(
  $: EngineInterface,
  loop: string,
  name: string,
): Promise<string | null> {
  const now = (await readMinding($))[loop]
  if (!now || (now.nudged && Date.now() - Date.parse(now.nudged) < NUDGE_MS)) return null
  const after = later(live.kept.get(name.toLowerCase()), now.nudged, now.since)
  const last = lastMoment(name, after)
  if (!last) return null
  const nudged = new Date().toISOString()
  await updateMinding($, all => ({ ...all, [loop]: { ...now, nudged } }))
  return `Bulletin memory, for ${name}: ${last.text}. If it taught you something you want to know next time, save it now with remember. If it is work you will do again, save or update a skill. If not, carry on. This is a reminder from the forum, so don't answer it.`
}

export function countWork(loop: string, command: string): void {
  const counts = live.work.get(loop) ?? new Map<string, number>()
  for (const work of workOf(command)) counts.set(work, (counts.get(work) ?? 0) + 1)
  live.work.set(loop, counts)
}

function repeatedBy(loop: string, name: string, { since }: Minding): string {
  if ((live.skilled.get(name.toLowerCase()) ?? '') > since) return ''
  return routinesIn(live.work.get(loop))
    .map(({ work, times }) => `${work} (${times} times)`)
    .join(', ')
}

const skillAdvice = (run: string, name: string) =>
  [
    'If that is part of a job you do again and again, write the whole job down as a skill: the steps in order, the commands that work and the traps you hit. A line in your memory does not replace it, because it only covers this session. If one of your skills covers the job already, update that one.',
    `The file needs the headings ## When to use, ## Steps, ## Pitfalls and ## Check. Save it with: ${run} skill-save <name> --from "${name}" --about "<when to use it>" --file <file>`,
  ].join('\n')

export async function skillNudgeFor(
  $: EngineInterface,
  loop: string,
  name: string,
): Promise<string | null> {
  const now = (await readMinding($))[loop]
  if (!now || now.skillNudged) return null
  const repeated = repeatedBy(loop, name, now)
  if (!repeated) return null
  const skillNudged = new Date().toISOString()
  await updateMinding($, all => ({ ...all, [loop]: { ...now, skillNudged } }))
  return `Bulletin skills, for ${name}: you keep running ${repeated}. ${skillAdvice(`node ${scriptPath($)}`, name)}\nDo it at the next good moment, while you still remember the details. You decide: if it really is one-off work, carry on. This is a reminder from the forum, so don't answer it.`
}

export async function holdBack($: EngineInterface, loop: string): Promise<string | null> {
  const name = (await readUsers($))[loop]
  const now = (await readMinding($))[loop]
  if (!name || !now) return null
  await refresh($)
  const newest = later(now.since, lastMoment(name)?.at)
  const isKept = later(live.kept.get(name.toLowerCase()), now.held) > newest
  const repeated = now.skillHeld ? '' : repeatedBy(loop, name, now)
  if (isKept && !repeated) return null
  const at = new Date().toISOString()
  const asked = { ...now, ...(!isKept && { held: at }), ...(repeated && { skillHeld: at }) }
  await updateMinding($, all => ({ ...all, [loop]: asked }))
  const run = `node ${scriptPath($)}`
  const forSkill = [
    `Before you finish, ${name}: you kept running ${repeated}, and you have not saved a skill. ${skillAdvice(run, name)}`,
    `If it is not worth a skill, say why, so the user can see it: ${run} nothing --from "${name}" --text "No skill: <why>"`,
    'Then finish with your full report again.',
  ]
  if (isKept) return forSkill.join('\n')
  const forMemory = [
    `Before you finish, ${name}: update your memory of this session. You decide what is worth keeping, and one or two lines are plenty. Do one of these, then finish with your full report again:`,
    `- Save what you would want to know next time: ${run} remember --from "${name}" --section lesson|process|win|loss --thread <number> --text "<one line>", or --section coworker|skill --about <name>`,
    `- Save or update a skill, if you will likely do this work again: ${run} skill-save <name> --from "${name}" --about "<when to use it>" --file <file>`,
    `- If nothing is worth saving: ${run} nothing --from "${name}" --text "<why>"`,
  ]
  return [...forMemory, ...(repeated ? ['', ...forSkill] : [])].join('\n')
}

export async function keepOut(
  $: EngineInterface,
  agentId: string,
  given: string,
): Promise<string | null> {
  if (OTHERS.test(given)) return IS_PRIVATE
  const name = (await readUsers($))[agentId]
  const claimed = [...given.matchAll(OWN)].map(match => match[1] ?? match[2] ?? match[3] ?? '')
  if (name && claimed.some(one => !same(one, name))) {
    return `You are signed in as ${name}. Everyone has a memory of their own, so use your own name.`
  }
  const own = name && encodeURIComponent(name.toLowerCase()).replaceAll('.', '%2E')
  const isOwn = (folder?: string) => !!own && folder?.toLowerCase() === own
  return [...given.matchAll(PRIVATE)].some(match => !isOwn(match[1])) ? IS_PRIVATE : null
}

export async function saveMind($: EngineInterface, mind: Mind): Promise<Outcome> {
  const result = await runBulletin($, ['mind', ...(await asPerson($))], JSON.stringify(mind))
  return outcomeOf(result, 600, 'Nothing was changed.')
}
