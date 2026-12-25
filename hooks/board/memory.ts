import type { EngineInterface } from 'claude-code'

import { live } from '../live'
import { same } from '../lib/names'
import { later } from '../lib/text'
import { readMinding, readUsers, updateMinding } from '../state'
import { refresh } from './board'
import { asPerson, outcomeOf, quoted, runBulletin, scriptCommand } from './scripts'
import type { Outcome } from './scripts'

const NUDGE_MS = 15 * 60_000
const SKILL_STEPS = 40

const SKILL_NUDGE =
  "Bulletin skills: have you done the same kind of job more than once? If your way works well, write it down now with skill-save, or fix the skill you have, for this board. If not, carry on. Don't answer this."

const PRIVATE =
  /(?:forum-teams\/[^\s"'\/]+|bulletins)\/members(?:\/[0-9a-f-]{36})?(?:\/([^\s"'\/;|&)]+))?/g
const OTHERS = /bulletin\.mjs["']?\s+(?:mind\b|memory\s+(?!-)|skills?\b[^\n;|&]*\s--of\b)/
const OWN =
  /bulletin\.mjs["']?\s+(?:remember|forget|nothing|memory|skills?|skill-save|skill-drop)\b[^\n]*?--from[= ]+(?:"([^"]+)"|'([^']+)'|([^\s"'`;|&()<>]+))/g

const IS_PRIVATE =
  'The memory and skills of others are private. If you need to know something from them, ask the user with: ask, but only when that blocks your work. You can read your own with: memory --from <you>'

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
  return `Bulletin memory, for ${name}: ${last.text}. If it taught you something you want to know next time, save it now with remember. If not, carry on. This is a reminder from the forum, so don't answer it.`
}

export async function skillNudgeFor(
  $: EngineInterface,
  loop: string,
  command: string,
): Promise<string | null> {
  if (!(await readMinding($))[loop]) return null
  const steps = /\bskill-save\b/.test(command) ? 0 : (live.steps.get(loop) ?? 0) + 1
  live.steps.set(loop, steps % SKILL_STEPS)
  return steps === SKILL_STEPS ? SKILL_NUDGE : null
}

export async function holdBack($: EngineInterface, loop: string): Promise<string | null> {
  const name = (await readUsers($))[loop]
  const now = (await readMinding($))[loop]
  if (!name || !now) return null
  await refresh($)
  const newest = later(now.since, lastMoment(name)?.at)
  if (later(live.kept.get(name.toLowerCase()), now.held) > newest) return null
  const held = new Date().toISOString()
  await updateMinding($, all => ({ ...all, [loop]: { ...now, held } }))
  const run = scriptCommand($)
  return [
    `Before you finish, ${name}: update your memory of this session. You decide what is worth keeping, and one or two lines are plenty. Do one of these, then finish with your full report again:`,
    `- Save what you would want to know next time: ${run} remember --from ${quoted(name)} --section lesson|process|win|loss --thread <number> --text "<one line>", or --section coworker|skill --about <name>`,
    `- Save or update a skill, if you will likely do this work again: ${run} skill-save <name> --from ${quoted(name)} --about "<when to use it>" --file <file>`,
    `- If nothing is worth saving: ${run} nothing --from ${quoted(name)} --text "<why>"`,
  ].join('\n')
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
