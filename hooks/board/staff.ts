import type { EngineInterface } from 'claude-code'

import { outcomeOf, quoted, runTeams, scriptCommand } from './scripts'
import type { Outcome } from './scripts'

const ACTS = ['hire', 'open', 'leave', 'rehire', 'close']
const UNCHANGED = 'The team was not changed.'

type Job = {
  name?: string
  role?: string
  model?: string
  effort?: string
  level?: string
  gender?: string
  reportsTo?: string
  speciality?: string
  character?: string
}

export type Staff = {
  act: 'hire' | 'leave' | 'rehire' | 'close'
  team: string
  name?: string
  opening?: string
  how?: string
  reason?: string
  person?: Job
  replacement?: Job
}

function detailsOf({ act, how, reason, person, replacement }: Staff) {
  if (act === 'hire') return person
  return act === 'leave' ? { how, reason, replacement } : {}
}

export async function saveStaff($: EngineInterface, staff: Staff): Promise<Outcome> {
  const { act, team, name = '', opening = '', person } = staff
  const hiring = person?.name ? 'hire' : 'open'
  const wanted = act === 'hire' ? hiring : act
  if (!ACTS.includes(wanted)) return { error: UNCHANGED }
  const who = act === 'close' ? [opening] : act === 'hire' ? [] : [name]
  const result = await runTeams($, [wanted, team, ...who], JSON.stringify(detailsOf(staff)))
  return outcomeOf(result, 300, UNCHANGED)
}

export async function tellStaff($: EngineInterface, staff: Staff, saved: string): Promise<void> {
  const { act, team, name = '', how, reason, person, replacement } = staff
  const isLeaving = act === 'leave'
  const job = act === 'hire' ? person : replacement
  const isOpen = !!job && !job.name
  const did = {
    hire: `hired ${person?.name || `a new ${person?.role}`}`,
    leave: `${how} ${name}`,
    rehire: `brought back ${name}`,
    close: 'took back an opening',
  }[act]
  const parts = [
    `The user ${did} on the team page of the bulletin, in the team "${team}". The team file is already changed: ${saved}`,
    isLeaving && reason && `Their reason: ${reason}`,
    isLeaving &&
      how === 'fired' &&
      `If ${name} is running, stop them now. Check what they left unfinished, uncommitted changes included, and give it to someone else.`,
    isLeaving &&
      how === 'retired' &&
      `If ${name} is running, let them finish the step they are on and hand over in the forum, then stop them.`,
    isLeaving && `Don't start ${name} again.`,
    isOpen &&
      `The user left the rest of the new member to you: choose a name, gender and character that fit the team's theme, and save them now with \`${scriptCommand($, 'teams')} hire ${quoted(team)}\` and {"opening": "<the id above>", "name": "", "gender": "", "character": ""} on stdin. The job, model and effort are the user's choice, so leave them as they are.`,
    (job || act === 'rehire') &&
      'Start them when there is work for them, on their saved model and effort, with a full brief.',
    'Tell the team in the forum in a short post, and update any notes of your own that list the team. Carry on with the rest of the work.',
  ]
  const consent = `The user ${did} on the team page of the bulletin, team ${team}`
  await $.prompt.submit({ text: parts.filter(Boolean).join('\n'), consent: consent.slice(0, 4000) })
}
