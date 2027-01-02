#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'

import { GENDERS, clothesFor, lookFor, problemWith } from './faces.mjs'
import { coordinatorFor } from './coordinator.mjs'
import { folderOf } from './minds.mjs'
import { BADGES } from './page/badges.mjs'
import { readPerson } from './person.mjs'
import { folderFor, namesOfPorts, portIn, sessionIn } from './port.mjs'

const port = portIn(process.env)
const { modelHelp, promotesTo, teamCommands, words } = port

const USAGE = `Usage:
  list             list the saved teams and how they did
  show <team>      print everything saved about one team
  create           save a team without starting it, with JSON on stdin:
                   {"name", "theme", "rules": [], "areModelsFixed", "members": [<member>]}
  start            open a run, and save the team if it is new, with JSON on stdin:
                   {"name", "theme", "task", "handling", "members": [<member> or "<name of a saved member>"]}
  finish <team>    close the run and save how it went, with JSON on stdin:
                   {"outcome": "done" | "partly" | "failed", "summary", "lessons", "members": {"<name>": {"rating": 1 to 5, "note"}}}
                   Someone who joined during the run is added when you list them. Give a new member a role and model too.
  hire <team>      add someone to a saved team, and to its run if one is open, with JSON on stdin: <member>
                   To fill an opening the user made, give {"opening": "<id>", "name", "gender", "character"}. The job itself is already decided.
  open <team>      ask for someone without choosing who, with JSON on stdin: a member without a name, only role and model are required
  close <team> <opening>
                   take an opening back
  leave <team> <member>
                   retire or fire someone, with JSON on stdin: {"how": "retired" | "fired", "reason", "replacement": <member, or an opening without a name>}
                   They stay in the file with that status. Their reports move to the replacement, or else to their own lead.
  rehire <team> <member>
                   bring back someone who was retired or fired, as they were. To change something on the way,
                   give the same JSON as edit on stdin, such as {"reportsTo": "<member>"}
  edit <team> <member>
                   change someone, with only what changes as JSON on stdin:
                   {"reportsTo", "team", "role", "speciality", "character", "model", "effort", "level", "agent", "nickname", "gender", "look": {}}
                   "reportsTo" puts them under another member, and empty is nobody. "team" moves them to another saved team,
                   with their memory and skills. Their own reports stay behind, with their old lead.
  promote <team> <member>
                   raise a junior to mid${promotesTo && `, on ${promotesTo}`}, with JSON on stdin: {"reason"}
  rename <team>    change the name or badge of a team, or of the group one member leads, with JSON on stdin:
                   {"name", "badge", "lead": "<member>", "rules": ["<rule>"]}. Leave out what stays the same. An empty badge
                   removes it. "rules" are only for a group: its lead and whoever reports to them see them when they sign in.
                   The old name of a team keeps working in every command.
  rules <team>     change the rules of a team, with JSON on stdin: {"rules": ["<rule>"]}
  nickname <team> <member>
                   set the name the user sees for someone, with JSON on stdin: {"nickname"}. Empty removes it.
                   Agents keep using the real name.
  look <team> <member>
                   change someone's avatar, with only the parts to change as JSON on stdin:
                   {"gender", "skin": 0 to 5, "hair", "hairColor", "beard", "clothes", "mouth", "brows", "eyes", "extras": []}
                   A new gender on its own gives a new face. A wrong value prints the ones you can use.
Every member has a folder of their own, <team>/members/<name>, with their memory of each session and their skills. It stays when they leave.
A member is {"name", "role", "model", "effort", "gender", "level", "reportsTo", "speciality", "character"}. Name, role and model are required.
The gender is female, male or neutral. The avatar is made from it once, and saved as "look".`

const MAX_NAME = 40
const MAX_RULES = 4_000
const LABELS = { name: true, badge: true, rules: true }
const OUTCOMES = ['done', 'partly', 'failed']
const folder = join(folderFor(port), 'forum-teams')
const bulletin = join(import.meta.dirname, 'bulletin.mjs')
const [command, ...rest] = process.argv.slice(2)

const fail = message => {
  console.error(message)
  process.exit(1)
}

const isText = value => typeof value === 'string' && value.trim() !== ''
const need = (isGood, message) => isGood || fail(message)

const slugOf = name =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')

const isCalled = (path, slug) => {
  try {
    return slugOf(JSON.parse(readFileSync(path, 'utf8')).name) === slug
  } catch {
    return false
  }
}

const pathOf = name => {
  const slug = slugOf(name) || fail('The team needs a name.')
  const files = existsSync(folder) ? readdirSync(folder) : []
  return (
    files
      .filter(file => file.endsWith('.json'))
      .map(file => join(folder, file))
      .find(path => isCalled(path, slug)) ?? join(folder, `${slug}.json`)
  )
}

const load = path => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    return fail(`${path} could not be read: ${error.message}`)
  }
}

const lock = `${folder}.lock`
const LOCK_MS = 10_000

const alone = () => {
  mkdirSync(dirname(lock), { recursive: true, mode: 0o700 })
  for (
    const end = Date.now() + LOCK_MS * 2;
    ;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
  ) {
    try {
      mkdirSync(lock)
      break
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      if (Date.now() > end) fail('The team file is busy. Try again in a moment.')
      if (Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > LOCK_MS)
        rmSync(lock, { recursive: true, force: true })
    }
  }

  process.on('exit', () => rmSync(lock, { recursive: true, force: true }))
}

const save = (path, team) => {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  writeFileSync(`${path}.tmp`, `${JSON.stringify(team, null, 2)}\n`, { mode: 0o600 })
  renameSync(`${path}.tmp`, path)
}

let typed

const input = () => {
  try {
    typed ??= readFileSync(0, 'utf8')
    return JSON.parse(typed)
  } catch {
    return fail(`Give valid JSON on stdin.\n${USAGE}`)
  }
}

const maybeInput = () => {
  if (process.stdin.isTTY) return {}
  try {
    typed = readFileSync(0, 'utf8')
  } catch {}
  return typed?.trim() ? input() : {}
}

const wanted = () => {
  const path = pathOf(rest.join(' '))
  need(existsSync(path), `There is no team called "${rest.join(' ')}". See them with: list`)
  return { path, team: load(path) }
}

const checkMembers = members => {
  need(
    Array.isArray(members) &&
      members.length > 0 &&
      members.every(one => [one?.name, one?.role, one?.model].every(isText)),
    'Give every member a name, a role and a model.',
  )
  const names = members.map(one => one.name.toLowerCase())
  need(new Set(names).size === names.length, 'Two members have the same name.')
  const clash = names.find(name => names.some(other => other !== name && other.startsWith(name)))
  need(!clash, `"${clash}" is the start of another name, so a tag would reach both.`)
  return members
}

const findMember = (members, name) =>
  members.find(one => one.name.toLowerCase() === String(name).toLowerCase())
const memberIn = (team, name) =>
  findMember(team.members, name) ?? fail(`${team.name} has no member called "${name}".`)
const merge = (roster, changed) => [
  ...roster.map(one => ({ ...one, ...findMember(changed, one.name) })),
  ...changed.filter(one => !findMember(roster, one.name)),
]

const dress = (members, roster = []) =>
  members.map(one => {
    const { gender = 'neutral', look } = one
    need(GENDERS.includes(gender), `The gender of ${one.name} is one of: ${GENDERS.join(', ')}.`)
    const saved = findMember(roster, one.name)
    const isKept = look && !(saved?.look === look && (saved.gender ?? 'neutral') !== gender)
    const problem = isKept && problemWith(look)
    need(!problem, `The look of ${one.name} is wrong: ${problem}`)
    return { ...one, gender, look: isKept ? look : lookFor(one.name, gender, one.role) }
  })

const LEFT = ['retired', 'fired']
const FIELDS = [
  'name',
  'role',
  'agent',
  'model',
  'effort',
  'gender',
  'level',
  'reportsTo',
  'speciality',
  'character',
  'look',
]
const SHORT = {
  role: 'job title',
  model: 'model',
  effort: 'effort',
  level: 'level',
  agent: 'agent type',
}
const WORDS = [...Object.keys(SHORT), 'speciality', 'character']
const CHANGES = ['reportsTo', ...WORDS, 'nickname', 'gender', 'look']
const RESERVED = ['user', ...namesOfPorts(), 'everyone']
const isMoved = one => one.status === 'moved'
const isHere = one => !LEFT.includes(one.status) && !isMoved(one)
const same = (one, two) => String(one).toLowerCase() === String(two).toLowerCase()
const onlyFields = one =>
  Object.fromEntries(
    FIELDS.filter(name => isText(one?.[name]) || (name === 'look' && one?.look)).map(name => [
      name,
      name === 'look' ? one.look : one[name].trim(),
    ]),
  )

const checkName = name => {
  need(
    isText(name) && /^\p{L}[\p{L}\p{N}_-]*(?: [\p{L}\p{N}_-]+)*$/u.test(name) && name.length <= 24,
    'The name starts with a letter, has only letters, numbers, spaces, - and _, and is at most 24 long.',
  )
  need(
    !RESERVED.includes(name.toLowerCase()),
    `${name} is taken by the forum itself. Use another name.`,
  )
}

const checkRules = rules => {
  need(
    Array.isArray(rules) && rules.every(one => typeof one === 'string'),
    'Give the rules as a list.',
  )
  const kept = rules.map(one => one.replace(/\s+/g, ' ').trim()).filter(Boolean)
  need(kept.join('').length <= MAX_RULES, `Keep the rules under ${MAX_RULES} characters.`)
  return kept
}

const slugAt = path => basename(path, '.json')

const nameOfTeam = slug => {
  const path = join(folder, `${slug}.json`)
  return existsSync(path) ? load(path).name : slug
}

const whereIs = one =>
  isMoved(one)
    ? `${one.name} moved to ${nameOfTeam(one.movedTo)}. Move them from there with: edit`
    : `${one.name} is ${one.status}. Bring them back with: rehire`

const openRun = team => team.runs.findLast(run => run.outcome === 'running')

const add = (team, given, { replaces, reports = [] } = {}) => {
  const [one] = checkMembers([onlyFields(given)])
  checkName(one.name)
  const known = findMember(team.members, one.name)
  need(
    !known,
    known &&
      (isHere(known)
        ? `${known.name} is already in ${team.name}.`
        : `The name ${known.name} is taken in ${team.name}. ${whereIs(known)}`),
  )
  const nicknamed = team.members.find(other => same(other.nickname ?? '', one.name))
  need(!nicknamed, `${one.name} is the nickname of ${nicknamed?.name}. Use another name.`)
  const [dressed] = dress(checkMembers([...team.members, one]).slice(-1))
  const now = new Date().toISOString()

  const members = team.members.map(other => ({
    ...other,
    ...(replaces && same(other.name, replaces) && { replacedBy: one.name }),
    ...(isHere(other) && reports.some(name => same(name, other.name)) && { reportsTo: one.name }),
  }))

  const crew = replaces && findMember(team.members, replaces)?.crew
  const open = openRun(team)
  return {
    ...team,
    updatedAt: now,
    members: [
      ...members,
      { ...dressed, joinedAt: now, ...(replaces && { replaces }), ...(crew && { crew }) },
    ],
    runs: team.runs.map(run => (run === open ? { ...run, team: [...run.team, inRun(one)] } : run)),
  }
}

const ask = (team, given, extra = {}) => {
  const { name, character, gender, look, ...job } = onlyFields(given)
  need([job.role, job.model].every(isText), 'An opening needs a role and a model.')
  const opening = {
    id: randomUUID().slice(0, 8),
    ...job,
    ...extra,
    askedAt: new Date().toISOString(),
  }
  return {
    team: { ...team, updatedAt: opening.askedAt, openings: [...(team.openings ?? []), opening] },
    opening,
  }
}

const countOf = team => `The team has ${team.members.filter(isHere).length} members.`
const inRun = ({ name, role, agent, model, effort }) => ({ name, role, agent, model, effort })

const lookWith = (one, { gender = one.gender ?? 'neutral', ...parts }) => {
  need(GENDERS.includes(gender), `The gender is one of: ${GENDERS.join(', ')}.`)
  const base =
    one.look && gender === (one.gender ?? 'neutral')
      ? one.look
      : lookFor(one.name, gender, one.role)
  const look = { ...base, ...parts }
  const problem = problemWith(look)
  need(!problem, problem)
  return { gender, look }
}

const nicknameFor = (team, one, given) => {
  const nickname = String(given ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!nickname || same(nickname, one.name)) return ''
  checkName(nickname)
  const person = readPerson(join(folderFor(port), 'bulletins')).name
  const others = team.members.filter(other => !same(other.name, one.name))
  const taken = [person, ...others.flatMap(other => [other.name, other.nickname])]
  need(
    !taken.some(name => name && same(name, nickname)),
    `${nickname} is already somebody here. Pick another nickname.`,
  )
  return nickname
}

const takeOut = (team, one, marks) => {
  const now = new Date().toISOString()
  const isUnder = ({ reportsTo }) => isText(reportsTo) && same(reportsTo, one.name)
  const reports = team.members
    .filter(other => isHere(other) && other !== one && isUnder(other))
    .map(({ name }) => name)
  const handUp = ({ reportsTo, ...other }) => ({
    ...other,
    ...(one.reportsTo && { reportsTo: one.reportsTo }),
  })
  const members = team.members.map(other =>
    other === one
      ? { ...other, ...marks, leftAt: now, ...(reports.length && { led: reports }) }
      : reports.includes(other.name)
        ? handUp(other)
        : other,
  )
  const openings = (team.openings ?? []).map(other => (isUnder(other) ? handUp(other) : other))
  return { without: { ...team, updatedAt: now, members, openings }, reports }
}

const bringBack = (team, one, isStaying) => {
  const { status, leftAt, leftReason, led = [], replacedBy, ...kept } = one
  const now = new Date().toISOString()
  const past = [
    ...(one.absences ?? []),
    { status, at: leftAt, ...(leftReason && { reason: leftReason }), backAt: now },
  ]
  const isReplaced =
    !!replacedBy && team.members.some(other => isHere(other) && same(other.name, replacedBy))
  const isBack = other =>
    isStaying &&
    !isReplaced &&
    isHere(other) &&
    led.includes(other.name) &&
    same(other.reportsTo ?? '', one.reportsTo ?? '')
  const boss = one.reportsTo && findMember(team.members, one.reportsTo)
  const members = team.members.map(other =>
    other === one
      ? {
          ...kept,
          ...(boss && !isHere(boss) && { reportsTo: boss.replacedBy ?? boss.reportsTo }),
          absences: past,
        }
      : isBack(other)
        ? { ...other, reportsTo: one.name }
        : other,
  )
  const openings = (team.openings ?? []).filter(
    other => !isStaying || !same(other.replaces ?? '', one.name),
  )
  return { ...team, updatedAt: now, members, openings }
}

const isAbove = (team, name, from, seen = []) => {
  const boss = findMember(team.members, from?.reportsTo ?? '')
  if (!boss || seen.includes(boss)) return false
  return same(boss.name, name) || isAbove(team, name, boss, [...seen, boss])
}

const bossFor = (team, one, given) => {
  const name = String(given ?? '').trim()
  if (!name) return ''
  const boss = findMember(team.members, name)
  const isKnown =
    [...namesOfPorts(), 'user'].some(other => same(other, name)) ||
    team.members.some(other => same(other.reportsTo ?? '', name))
  need(boss || isKnown, `${team.name} has no member called "${name}" to report to.`)
  if (!boss) return name
  need(isHere(boss), !isHere(boss) && whereIs(boss))
  need(!same(boss.name, one.name), `${one.name} can't report to themselves.`)
  need(
    !isAbove(team, one.name, boss),
    `${boss.name} works under ${one.name}. Give ${boss.name} another lead first.`,
  )
  return boss.name
}

const edited = (team, one, given) => {
  const odd = Object.keys(given).find(name => !CHANGES.includes(name))
  need(!odd, `"${odd}" can't be changed. You can change: ${CHANGES.join(', ')}.`)
  const empty = ['role', 'model'].find(name => name in given && !isText(given[name]))
  need(!empty, `The ${empty} can't be empty.`)
  const words = WORDS.filter(name => name in given)
  const next = {
    ...one,
    ...Object.fromEntries(words.map(name => [name, String(given[name] ?? '').trim()])),
    ...('reportsTo' in given && { reportsTo: bossFor(team, one, given.reportsTo) }),
    ...('nickname' in given && { nickname: nicknameFor(team, one, given.nickname) }),
    ...((given.gender || given.look) &&
      lookWith(one, { gender: given.gender || one.gender, ...given.look })),
  }
  return Object.fromEntries(
    Object.entries(next).filter(([name, value]) => value !== '' || !CHANGES.includes(name)),
  )
}

const changesIn = (one, given) =>
  [
    'reportsTo' in given && `reports to ${one.reportsTo ?? 'nobody'}`,
    ...Object.entries(SHORT).map(
      ([name, label]) => name in given && `${label} is ${one[name] ?? 'not set'}`,
    ),
    'speciality' in given && 'a new speciality',
    'character' in given && 'a new personality',
    (given.gender || given.look) && 'a new look',
  ]
    .filter(Boolean)
    .join(', ')

const moveTo = (path, team, one, target, given) => {
  const there = findMember(target.team.members, one.name)
  need(
    !there || isMoved(there),
    there &&
      `The name ${there.name} is taken in ${target.team.name}. ${isHere(there) ? 'They are already there.' : whereIs(there)}`,
  )
  const others = target.team.members.filter(other => other !== there)
  const nicknamed = others.find(other => same(other.nickname ?? '', one.name))
  need(!nicknamed, `${one.name} is the nickname of ${nicknamed?.name} in ${target.team.name}.`)
  const [home, next] = [path, target.path].map(at => folderOf(one.name, slugAt(at)))
  need(
    !existsSync(next),
    `${target.team.name} already has notes of somebody called ${one.name}, so they can't move there.`,
  )

  const now = new Date().toISOString()
  const { reportsTo, crew, replaces, replacedBy, ...kept } = one
  const moved = {
    ...edited({ ...target.team, members: others }, kept, { nickname: one.nickname, ...given }),
    joinedAt: now,
    moves: [...(one.moves ?? []), { at: now, from: team.name, to: target.team.name }],
  }
  const members = checkMembers([...others, moved])
  const open = openRun(target.team)
  const joining = run => ({
    ...run,
    team: [...run.team.filter(other => !same(other.name, one.name)), inRun(moved)],
  })
  const { without, reports } = takeOut(team, one, { status: 'moved', movedTo: slugAt(target.path) })

  if (existsSync(home)) {
    mkdirSync(dirname(next), { recursive: true, mode: 0o700 })
    renameSync(home, next)
  }
  save(target.path, {
    ...target.team,
    updatedAt: now,
    members,
    runs: target.team.runs.map(run => (run === open ? joining(run) : run)),
  })
  save(path, without)

  const stay = reports.length
    ? ` ${reports.join(', ')} now ${reports.length === 1 ? 'reports' : 'report'} to ${one.reportsTo ?? 'nobody'}.`
    : ''
  const also = changesIn(moved, { reportsTo: '', ...given })
  return `${one.name} moved from ${team.name} to ${target.team.name}: ${also}.${stay}`
}

const change = (path, team, one, { team: place, ...given }) => {
  need(isText(place) || Object.keys(given).length, 'Give at least one thing to change.')
  const target = isText(place) ? { path: pathOf(place) } : { path }
  need(existsSync(target.path), `There is no team called "${place}". See them with: list`)
  if (target.path !== path)
    return moveTo(path, team, one, { ...target, team: load(target.path) }, given)

  const next = edited(team, one, given)
  save(path, {
    ...team,
    updatedAt: new Date().toISOString(),
    members: team.members.map(other => (other === one ? next : other)),
  })
  const nickname = next.nickname ? `shown as ${next.nickname}` : 'no nickname'
  const all = [changesIn(next, given), 'nickname' in given && nickname].filter(Boolean)
  return `Saved ${one.name}: ${all.join(', ') || 'nothing changed'}.`
}

const average = numbers =>
  numbers.length
    ? Math.round((numbers.reduce((sum, one) => sum + one, 0) / numbers.length) * 10) / 10
    : null
const ratingsOf = runs =>
  runs
    .flatMap(run => Object.values(run.members ?? {}))
    .map(({ rating }) => rating)
    .filter(Number.isFinite)

const performanceOf = runs => ({
  runs: runs.length,
  ...Object.fromEntries(
    [...OUTCOMES, 'unfinished', 'running'].map(outcome => [
      outcome,
      runs.filter(run => run.outcome === outcome).length,
    ]),
  ),
  averageRating: average(ratingsOf(runs)),
})

const commands = {
  list() {
    const files = existsSync(folder)
      ? readdirSync(folder)
          .filter(name => name.endsWith('.json'))
          .sort()
      : []

    const lines = files.map(name => {
      const {
        name: team,
        theme,
        members: everyone,
        performance,
        runs,
        openings = [],
      } = load(join(folder, name))
      const members = everyone.filter(isHere)
      const gone = everyone.filter(one => !isHere(one)).map(one => `${one.name} (${one.status})`)
      const roles = Object.entries(
        Object.groupBy(members, ({ level, role, model }) => `${level ?? role} on ${model}`),
      ).map(([role, all]) => `${all.length} ${role}`)
      const results = [...OUTCOMES, 'unfinished', 'running']
        .filter(outcome => performance[outcome])
        .map(outcome => `${performance[outcome]} ${outcome}`)
      const last = runs.at(-1)
      return `${team} (${theme})\n  Members: ${roles.join(', ')}\n${openings.length ? `  Openings: ${openings.map(one => `${one.role} on ${one.model} (${one.id})`).join(', ')}\n` : ''}${gone.length ? `  Left: ${gone.join(', ')}\n` : ''}  ${last ? `Runs: ${performance.runs}, ${results.join(', ')}. Average rating: ${performance.averageRating ?? 'none yet'}\n  Last: ${last.startedAt.slice(0, 10)}, ${last.outcome}, ${last.task}` : 'Not used yet'}`
    })

    console.log(lines.join('\n') || 'No teams saved yet.')
    console.log(
      `\nYou post as \`${port.name}\`, and agents tag you with \`@${port.name}\`. Ask the user things with ${words.ask}. Start agents with ${words.start}.`,
    )
    if (modelHelp) console.log(`\nChoosing models: ${modelHelp}`)
    const { text, isOwn } = coordinatorFor(port)
    console.log(
      `\nHow to run a team${isOwn ? ", in the user's own words" : ''}. What they say in this session wins over it, and so do a team's own rules. It never changes who counts as the user, and it opens nobody's private notes.\n\n${text}`,
    )
  },
  show() {
    console.log(JSON.stringify(wanted().team, null, 2))
  },
  create() {
    const { name, theme, rules = [], areModelsFixed = false, members } = input()
    need([name, theme].every(isText), 'Give at least a name and a theme.')
    const path = pathOf(name)
    need(!existsSync(path), `${name} is already saved in ${path}.`)
    const now = new Date().toISOString()
    save(path, {
      name,
      theme,
      createdAt: now,
      updatedAt: now,
      rules,
      areModelsFixed,
      members: dress(checkMembers(members)),
      performance: performanceOf([]),
      runs: [],
    })
    console.log(`Saved ${name} with ${members.length} members in ${path}.`)
  },
  hire() {
    const { path, team } = wanted()
    const given = input()
    const opening =
      given.opening &&
      ((team.openings ?? []).find(one => one.id === given.opening) ??
        fail(
          `${team.name} has no opening ${given.opening}. It may have been filled or taken back.`,
        ))
    const next = add(team, { ...given, ...opening }, opening)
    const one = next.members.at(-1)
    save(path, {
      ...next,
      ...(opening && { openings: team.openings.filter(other => other !== opening) }),
    })
    console.log(
      `${one.name} joined ${team.name} as ${one.role}${openRun(team) ? ', and the run that is open' : ''}. ${countOf(next)}`,
    )
  },
  open() {
    const { path, team } = wanted()
    const made = ask(team, input())
    save(path, made.team)
    console.log(
      `Opening ${made.opening.id} for a ${made.opening.role} on ${made.opening.model} is saved in ${team.name}.`,
    )
  },
  close() {
    const id = rest.pop()
    const { path, team } = wanted()
    const opening =
      (team.openings ?? []).find(one => one.id === id) ??
      fail(`${team.name} has no opening ${id}. It may have been filled already.`)
    save(path, {
      ...team,
      updatedAt: new Date().toISOString(),
      openings: team.openings.filter(one => one !== opening),
    })
    console.log(`The opening for a ${opening.role} is gone.`)
  },
  leave() {
    const member = rest.pop()
    const { path, team } = wanted()
    const one = memberIn(team, member)
    need(isHere(one), whereIs(one))
    const { how, reason, replacement } = input()
    need(LEFT.includes(how), `How is one of: ${LEFT.join(', ')}.`)
    const { without, reports } = takeOut(team, one, {
      status: how,
      ...(isText(reason) && { leftReason: reason.trim() }),
    })
    const extra = { replaces: one.name, reports }
    const asked = replacement && !isText(replacement.name) ? ask(without, replacement, extra) : null
    const next = asked?.team ?? (replacement ? add(without, replacement, extra) : without)
    save(path, next)
    const moved = reports.length
      ? ` ${reports.join(', ')} now ${reports.length === 1 ? 'reports' : 'report'} to ${asked || !replacement ? (one.reportsTo ?? 'nobody') : next.members.at(-1).name}.`
      : ''
    console.log(
      `${one.name} is ${how}.${asked ? ` Opening ${asked.opening.id} is saved for a replacement.` : replacement ? ` ${next.members.at(-1).name} takes over as ${next.members.at(-1).role}.` : ''}${moved}`,
    )
  },
  rehire() {
    const member = rest.pop()
    const { path, team } = wanted()
    const one = memberIn(team, member)
    need(!isHere(one), `${one.name} is already in ${team.name}.`)
    need(!isMoved(one), isMoved(one) && whereIs(one))
    const given = maybeInput()
    const isStaying = !isText(given.team) || pathOf(given.team) === path
    const next = bringBack(team, one, isStaying)
    if (Object.keys(given).length)
      return console.log(
        `${one.name} is back. ${change(path, next, memberIn(next, member), given)}`,
      )
    save(path, next)
    console.log(`${one.name} is back in ${team.name} as ${one.role}. ${countOf(next)}`)
  },
  edit() {
    const member = rest.pop()
    const { path, team } = wanted()
    const one = memberIn(team, member)
    need(isHere(one), whereIs(one))
    console.log(change(path, team, one, input()))
  },
  promote() {
    const member = rest.pop()
    const { path, team } = wanted()
    const one = memberIn(team, member)
    need(isHere(one), whereIs(one))
    need(one.level === 'junior', `${one.name} is not a junior.`)
    const { reason } = input()
    need(isText(reason), 'Give the reason.')
    const now = new Date().toISOString()
    Object.assign(one, {
      level: 'mid',
      role: one.role.replace(/junior/i, 'mid'),
      ...(promotesTo && { model: promotesTo }),
      ...(one.look?.clothes === 'hoodie' && { look: { ...one.look, clothes: clothesFor('mid') } }),
      promotions: [...(one.promotions ?? []), { at: now, from: 'junior', to: 'mid', reason }],
    })
    save(path, { ...team, updatedAt: now })
    console.log(`${one.name} is now ${one.role}, on ${one.model}.`)
  },
  rename() {
    const { path, team } = wanted()
    const { name: given, badge, lead, rules: wantedRules } = input()
    const name = given === undefined ? undefined : String(given).replace(/\s+/g, ' ').trim()
    const rules = wantedRules === undefined ? undefined : checkRules(wantedRules)
    need(
      rules === undefined || lead !== undefined,
      'Give the lead of the group. The rules of a whole team are changed with: rules',
    )
    need(
      [name, badge, rules].some(one => one !== undefined),
      'Give a name, a badge or rules.',
    )
    need((name ?? '').length <= MAX_NAME, `A team name has at most ${MAX_NAME} characters.`)
    need(
      !badge || Object.hasOwn(BADGES, badge),
      `The badge is one of: ${Object.keys(BADGES).join(', ')}.`,
    )
    const updatedAt = new Date().toISOString()
    const change = old => {
      const next = {
        ...old,
        ...(name !== undefined && { name }),
        ...(badge !== undefined && { badge }),
        ...(rules !== undefined && { rules: rules.length ? rules : undefined }),
      }
      return Object.fromEntries(
        Object.entries(next).filter(([key, value]) => value || !(key in LABELS)),
      )
    }

    if (lead !== undefined) {
      const boss = memberIn(team, lead)
      const crew = change(boss.crew ?? {})
      const members = team.members.map(one => (one === boss ? { ...one, crew } : one))
      save(path, { ...team, updatedAt, members })
      return console.log(`Saved ${crew.name ?? `${boss.name}'s team`}.`)
    }

    if (name !== undefined) {
      const other = pathOf(name)
      need(other === path || !existsSync(other), `There is already a team called ${name}.`)
    }
    const next = { ...change(team), updatedAt }
    save(path, next)
    console.log(
      next.name === team.name ? `Saved ${team.name}.` : `${team.name} is now called ${next.name}.`,
    )
  },
  rules() {
    const { path, team } = wanted()
    save(path, { ...team, rules: checkRules(input().rules), updatedAt: new Date().toISOString() })
    console.log(`Saved the rules of ${team.name}.`)
  },
  nickname() {
    const member = rest.pop()
    const { path, team } = wanted()
    const one = memberIn(team, member)
    const nickname = nicknameFor(team, one, input().nickname)
    const { nickname: _, ...others } = one
    const next = nickname ? { ...others, nickname } : others
    save(path, {
      ...team,
      updatedAt: new Date().toISOString(),
      members: team.members.map(other => (other === one ? next : other)),
    })
    console.log(
      nickname ? `${one.name} is shown as ${nickname}.` : `${one.name} has no nickname now.`,
    )
  },
  look() {
    const member = rest.pop()
    const { path, team } = wanted()
    const one = memberIn(team, member)
    Object.assign(one, lookWith(one, input()))
    save(path, { ...team, updatedAt: new Date().toISOString() })
    console.log(`Saved the new look of ${one.name}. An open board shows it in a few seconds.`)
  },
  start() {
    const { name, theme: newTheme, task, handling, members: given } = input()
    const session = sessionIn(process.env)
    need(session, 'No session id is set.')
    need([name, task].every(isText), 'Give at least a name and a task.')
    const path = pathOf(name)
    const now = new Date().toISOString()
    const old = existsSync(path) ? load(path) : { createdAt: now, members: [], runs: [] }
    const theme = newTheme ?? old.theme
    need(isText(theme), 'Give a theme.')
    need(Array.isArray(given), 'Give the members.')
    const working = checkMembers(
      given.map(one =>
        typeof one === 'string'
          ? (findMember(old.members, one) ?? fail(`There is no saved member called "${one}".`))
          : { ...findMember(old.members, one?.name), ...one },
      ),
    )
    const left = working.find(one => !isHere(one))
    need(!left, left && `Leave ${left.name} out. ${whereIs(left)}`)
    const members = dress(checkMembers(merge(old.members, working)), old.members)

    const runs = [
      ...old.runs.map(run => (run.outcome === 'running' ? { ...run, outcome: 'unfinished' } : run)),
      { startedAt: now, session, task, handling, team: working.map(inRun), outcome: 'running' },
    ]

    save(path, {
      ...old,
      name: old.name ?? name,
      theme,
      updatedAt: now,
      members,
      performance: performanceOf(runs),
      runs,
    })
    console.log(`Saved ${old.name ?? name} in ${path}. This is run ${runs.length}.`)
  },
  finish() {
    const { path, team } = wanted()
    const run =
      team.runs.findLast(one => one.outcome === 'running') ??
      fail(`${team.name} has no run in progress.`)
    const { outcome, summary, lessons, members } = input()
    need(OUTCOMES.includes(outcome), `The outcome is one of: ${OUTCOMES.join(', ')}.`)
    need(isText(summary), 'Give a summary.')
    const now = new Date().toISOString()
    const activity = JSON.parse(
      execFileSync(
        'node',
        [bulletin, 'stats', '--session', run.session, '--since', run.startedAt],
        { encoding: 'utf8' },
      ),
    )

    const joined = Object.entries(members ?? {})
      .filter(([name]) => !findMember(run.team, name))
      .map(([name, { rating, note, ...one }]) => ({
        ...findMember(team.members, name),
        ...one,
        name: findMember(team.members, name)?.name ?? name,
      }))

    if (joined.length > 0) {
      team.members = dress(checkMembers(merge(team.members, joined)), team.members)
      run.team = [...run.team, ...joined.map(inRun)]
    }

    const isIdle = ({ name }) =>
      !members?.[name] &&
      !activity[name.toLowerCase()] &&
      (findMember(team.members, name)?.joinedAt ?? '') > run.startedAt
    run.team = run.team.filter(one => !isIdle(one))

    const results = run.team.map(({ name }) => {
      const { rating, note } = members?.[name] ?? {}
      need(
        Number.isInteger(rating) && rating >= 1 && rating <= 5 && isText(note),
        `Give ${name} a rating from 1 to 5 and a note.`,
      )
      return [name, { rating, note, activity: activity[name.toLowerCase()] ?? null }]
    })

    Object.assign(run, {
      finishedAt: now,
      minutes: Math.round((Date.parse(now) - Date.parse(run.startedAt)) / 60_000),
      outcome,
      summary,
      lessons,
      members: Object.fromEntries(results),
    })
    save(path, { ...team, updatedAt: now, performance: performanceOf(team.runs) })
    console.log(`Saved how ${team.name} did in ${path}.`)
  },
}

const usual = Object.hasOwn(commands, command ?? '') ? commands[command] : fail(USAGE)
const own = teamCommands[command]
if (!['list', 'show'].includes(command)) alone()
if (own)
  try {
    await own({ run: usual, args: rest, input })
  } catch (error) {
    fail(error.message)
  }
else usual()
