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
import { join } from 'node:path'

import { folderIn } from './port.mjs'

export const SECTIONS = {
  lesson: { label: 'Lessons learned', max: 5, needs: 'thread' },
  process: { label: 'Best processes', max: 3, needs: 'thread' },
  win: { label: 'Big wins', max: 3, needs: 'thread' },
  loss: { label: 'Big losses', max: 3, needs: 'thread' },
  coworker: { label: 'Favourite coworkers', max: 3, needs: 'about' },
  skill: { label: 'Favourite skills', max: 3, needs: 'about' },
}

export const MAX_LINES = Object.values(SECTIONS).reduce((sum, { max }) => sum + max, 0)

export const MAX_TEXT = 160

export const MAX_SKILLS = 10

export const MAX_KEPT = 10

export const MAX_HANDOVER = 3000

const MAX_SKILL_LINES = 100
const MAX_SKILL_TEXT = 8000
const MIN_TEXT = 15
const KEPT_CHECKS = 5
const PARTS = ['When to use', 'Steps', 'Pitfalls', 'Check']
const SKILL = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/
const BOARD = /^[0-9a-f-]{36}$/
const SECRET =
  /\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|sk-[\w-]{20,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/
const LOCK_MS = 5_000

export class Refused extends Error {}

export const hasSecret = text => SECRET.test(text)

const refuse = text => {
  throw new Refused(text)
}

const need = (isGood, text) => isGood || refuse(text)
const flat = text =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
const same = (one, two) => flat(one).toLowerCase() === flat(two).toLowerCase()
export const folderOf = (name, team, board) => {
  const own = encodeURIComponent(flat(name).toLowerCase()).replaceAll('.', '%2E')
  need(own, 'Give a name.')
  const base = folderIn(process.env)
  return team
    ? join(base, 'forum-teams', team, 'members', own)
    : join(base, 'bulletins', 'members', board, own)
}

const parse = (path, empty) => {
  if (!existsSync(path)) return empty

  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return refuse(`${path} could not be read, so nothing was changed.`)
  }
}

const put = (path, text) => {
  mkdirSync(join(path, '..'), { recursive: true, mode: 0o700 })
  const part = `${path}.${randomUUID().slice(0, 8)}.tmp`
  writeFileSync(part, text, { mode: 0o600 })
  renameSync(part, path)
}

export const alone = (folder, act) => {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const lock = join(folder, '.lock')

  for (
    const end = Date.now() + LOCK_MS * 2;
    ;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40)
  ) {
    try {
      mkdirSync(lock)
      break
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      need(Date.now() < end, 'Somebody else is saving right now. Try again in a moment.')
      if (Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > LOCK_MS)
        rmSync(lock, { recursive: true, force: true })
    }
  }

  try {
    return act()
  } finally {
    rmSync(lock, { recursive: true, force: true })
  }
}

const memoryPath = (folder, board) =>
  join(folder, 'memory', `${BOARD.test(board) ? board : refuse('There is no such session.')}.json`)
const order = Object.keys(SECTIONS)
const sorted = lines =>
  [...lines].sort((one, two) => order.indexOf(one.section) - order.indexOf(two.section))

export const memoryIn = (folder, board) => {
  const { lines = [], checks = [], savedAt = '', handover } = parse(memoryPath(folder, board), {})
  return {
    lines: sorted(lines.filter(one => SECTIONS[one.section])),
    checks,
    savedAt,
    ...(handover && { handover }),
  }
}

const changeMemory = (folder, board, change) =>
  alone(folder, () => {
    const next = { ...change(memoryIn(folder, board)), savedAt: new Date().toISOString() }
    put(memoryPath(folder, board), `${JSON.stringify(next, null, 2)}\n`)
    return next
  })

export const saveHandover = (folder, board, given) => {
  const text = String(given ?? '').trim()
  need(
    text.length >= MIN_TEXT,
    "Say what is done, what is open, which threads and files matter, and what's next.",
  )
  need(
    text.length <= MAX_HANDOVER,
    `A handover has at most ${MAX_HANDOVER} characters, and this one has ${text.length}. Point to threads and files instead of repeating them.`,
  )
  need(!hasSecret(text), 'This looks like it has a key or token in it. Never save secrets.')
  return changeMemory(folder, board, now => ({
    ...now,
    handover: { text, at: new Date().toISOString() },
  }))
}

export const dropHandover = (folder, board) =>
  changeMemory(folder, board, ({ handover, ...now }) =>
    handover ? now : refuse('There is no handover here.'),
  )

const keptPath = folder => join(folder, 'kept.json')

export const keptIn = folder => sorted(parse(keptPath(folder), []))

const putKept = (folder, lines) => put(keptPath(folder), `${JSON.stringify(lines, null, 2)}\n`)

const putMemory = (folder, board, now) =>
  put(memoryPath(folder, board), `${JSON.stringify(now, null, 2)}\n`)

const keptLine = (folder, id) =>
  keptIn(folder).find(one => one.id === id) ?? refuse('That line is gone.')

export const keepLine = (folder, board, id) =>
  alone(folder, () => {
    const now = memoryIn(folder, board)
    const line = lineOf(now, id)
    const kept = keptIn(folder)
    need(
      kept.length < MAX_KEPT,
      `${MAX_KEPT} lines are kept already, which is the most. Stop keeping one first.`,
    )
    putKept(folder, [...kept, { ...line, board, keptAt: new Date().toISOString() }])
    putMemory(folder, board, { ...now, lines: now.lines.filter(one => one !== line) })
  })

export const releaseLine = (folder, id) =>
  alone(folder, () => {
    const { board, keptAt, ...line } = keptLine(folder, id)
    const now = memoryIn(folder, board)
    putMemory(folder, board, { ...now, lines: sorted([...now.lines, line]) })
    putKept(
      folder,
      keptIn(folder).filter(one => one.id !== id),
    )
  })

export const editKept = (folder, id, given) => {
  const text = checkText(given)
  return alone(folder, () => {
    keptLine(folder, id)
    putKept(
      folder,
      keptIn(folder).map(one =>
        one.id === id ? { ...one, text, editedAt: new Date().toISOString() } : one,
      ),
    )
  })
}

export const dropKept = (folder, id) =>
  alone(folder, () => {
    keptLine(folder, id)
    putKept(
      folder,
      keptIn(folder).filter(one => one.id !== id),
    )
  })

export const sessionsIn = folder => {
  const path = join(folder, 'memory')
  const boards = existsSync(path)
    ? readdirSync(path)
        .filter(name => name.endsWith('.json'))
        .map(name => name.slice(0, -5))
        .filter(id => BOARD.test(id))
    : []
  return boards
    .map(board => ({ board, ...memoryIn(folder, board) }))
    .sort((one, two) => two.savedAt.localeCompare(one.savedAt))
}

const wordsIn = text =>
  new Set(
    flat(text)
      .toLowerCase()
      .match(/[\p{L}\p{N}]{3,}/gu) ?? [],
  )

const isAlike = (one, two) => {
  const [first, second] = [wordsIn(one), wordsIn(two)]
  const shared = [...first].filter(word => second.has(word)).length
  return (
    same(one, two) ||
    (Math.min(first.size, second.size) > 3 && shared / (first.size + second.size - shared) >= 0.75)
  )
}

const checkText = given => {
  const text = flat(given)
  need(text.length >= MIN_TEXT, 'Say what happened and why it matters, in one plain line.')
  need(
    text.length <= MAX_TEXT,
    `A line has at most ${MAX_TEXT} characters, and this one has ${text.length}. Keep only what matters.`,
  )
  need(!SECRET.test(text), 'This looks like it has a key or token in it. Never save secrets.')
  return text
}

export const lineText = ({ text, about, thread }) =>
  `${about ? `${about}: ` : ''}${text}${thread ? ` (thread ${thread})` : ''}`

export const showLines = lines =>
  order
    .flatMap(section => {
      const own = lines
        .map((one, index) => ({ ...one, number: index + 1 }))
        .filter(one => one.section === section)
      return own.length
        ? [
            `${SECTIONS[section].label} (${own.length} of ${SECTIONS[section].max})`,
            ...own.map(one => `  ${one.number}. ${lineText(one)}`),
          ]
        : []
    })
    .join('\n')

export const remember = (folder, board, { section, text: given, thread, about, replace }) => {
  const kind = SECTIONS[section] ?? refuse(`The section is one of: ${order.join(', ')}.`)
  const text = checkText(given)
  if (kind.needs === 'thread')
    need(
      thread,
      'Add --thread <number>: the thread that shows it. Without one it is only an opinion.',
    )
  else
    need(
      flat(about),
      section === 'coworker'
        ? 'Add --about <name>: who it is.'
        : 'Add --about <skill>: which skill it is.',
    )
  const line = {
    id: randomUUID().slice(0, 8),
    section,
    text,
    ...(kind.needs === 'thread' ? { thread } : { about: flat(about).slice(0, 60) }),
    at: new Date().toISOString(),
  }
  const kept = keptIn(folder).find(
    one =>
      one.section === section &&
      (line.about ? same(one.about, line.about) : isAlike(one.text, text)),
  )
  need(!kept, kept && `The user already keeps this for every session: ${kept.text}`)
  return changeMemory(folder, board, now => {
    const old =
      replace === undefined
        ? null
        : (now.lines[Number(replace) - 1] ?? refuse(`You have no line ${replace}.`))
    const others = now.lines.filter(one => one !== old)
    const twin = others.find(
      one =>
        one.section === section &&
        (line.about ? same(one.about, line.about) : isAlike(one.text, text)),
    )
    need(
      !twin,
      twin &&
        `You already have this as line ${now.lines.indexOf(twin) + 1}: ${lineText(twin)}\nTo improve it, add --replace ${now.lines.indexOf(twin) + 1}.`,
    )
    const full = others.filter(one => one.section === section)
    need(
      full.length < kind.max,
      `${kind.label} is full. Keep only what matters most: if this is worth more than one of these, add --replace <number>.\n${full.map(one => `  ${now.lines.indexOf(one) + 1}. ${lineText(one)}`).join('\n')}`,
    )
    return { ...now, lines: sorted([...others, line]) }
  })
}

export const forget = (folder, board, number) =>
  changeMemory(folder, board, now => {
    const old = now.lines[Number(number) - 1] ?? refuse(`You have no line ${number ?? ''}.`)
    return { ...now, lines: now.lines.filter(one => one !== old) }
  })

export const nothing = (folder, board, given) => {
  const reason = flat(given).slice(0, MAX_TEXT)
  need(reason.length >= 10, 'Say in a few words why nothing is worth saving, with --text.')
  return changeMemory(folder, board, now => ({
    ...now,
    checks: [...now.checks, { at: new Date().toISOString(), reason }].slice(-KEPT_CHECKS),
  }))
}

const lineOf = (now, id) =>
  now.lines.find(one => one.id === id) ??
  refuse('That line is gone. It may have just been replaced.')

export const editLine = (folder, board, id, given) => {
  const text = checkText(given)
  return changeMemory(folder, board, now => {
    const old = lineOf(now, id)
    return {
      ...now,
      lines: now.lines.map(one =>
        one === old ? { ...one, text, editedAt: new Date().toISOString() } : one,
      ),
    }
  })
}

export const dropLine = (folder, board, id) =>
  changeMemory(folder, board, now => {
    const old = lineOf(now, id)
    return { ...now, lines: now.lines.filter(one => one !== old) }
  })

const skillFolder = (folder, name) =>
  join(
    folder,
    'skills',
    SKILL.test(name ?? '')
      ? name
      : refuse(
          'The name of a skill has only small letters, numbers and dashes, such as test-a-pull-request.',
        ),
  )
const HEAD = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

const fieldsOf = text =>
  Object.fromEntries(
    (HEAD.exec(text)?.[1] ?? '').split('\n').flatMap(line => {
      const [, name, value] = /^(\w+):\s*(.*)$/.exec(line.trim()) ?? []
      if (!name) return []

      try {
        return [[name, value.startsWith('"') ? JSON.parse(value) : value]]
      } catch {
        return [[name, value]]
      }
    }),
  )

export const skillIn = (folder, name) => {
  const path = join(skillFolder(folder, name), 'SKILL.md')
  if (!existsSync(path)) return null
  const text = readFileSync(path, 'utf8')
  const { description = '', created = '', updated = '', session = '' } = fieldsOf(text)
  return {
    name,
    about: description,
    created,
    updated,
    session,
    body: text.replace(HEAD, '').trim(),
    path,
  }
}

export const skillsIn = folder => {
  const path = join(folder, 'skills')
  return existsSync(path)
    ? readdirSync(path)
        .filter(name => SKILL.test(name))
        .sort()
        .flatMap(name => skillIn(folder, name) ?? [])
    : []
}

export const saveSkill = (folder, board, name, { about, body: given }) => {
  const path = join(skillFolder(folder, name), 'SKILL.md')
  const says = flat(about)
  const body = String(given ?? '')
    .replace(HEAD, '')
    .trim()
  const missing = PARTS.filter(part => !new RegExp(`^##\\s+${part}\\s*$`, 'im').test(body))
  need(
    !missing.length,
    `A skill needs these headings, each on its own line: ${PARTS.map(part => `## ${part}`).join(', ')}. Missing: ${missing.join(', ')}.`,
  )
  need(
    body.split('\n').length <= MAX_SKILL_LINES && body.length <= MAX_SKILL_TEXT,
    `A skill has at most ${MAX_SKILL_LINES} lines and ${MAX_SKILL_TEXT} characters. Keep the steps, and leave out the story.`,
  )
  need(
    !SECRET.test(body) && !SECRET.test(says),
    'This looks like it has a key or token in it. Never save secrets.',
  )
  return alone(folder, () => {
    const all = skillsIn(folder)
    const old = all.find(one => one.name === name)
    const description = says || old?.about || refuse('Add --about "<when to use it>", in one line.')
    need(description.length <= MAX_TEXT, `--about has at most ${MAX_TEXT} characters.`)
    need(
      old || all.length < MAX_SKILLS,
      `You have ${MAX_SKILLS} skills, which is the most. Update one of these, or remove one with skill-drop:\n${all.map(one => `  ${one.name}: ${one.about}`).join('\n')}`,
    )
    const now = new Date().toISOString()
    put(
      path,
      `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\ncreated: ${old?.created || now}\nupdated: ${now}\nsession: ${board}\n---\n\n${body}\n`,
    )
    return { isNew: !old, others: all.filter(one => one !== old) }
  })
}

export const dropSkill = (folder, name) => {
  const path = skillFolder(folder, name)
  need(existsSync(path), `There is no skill called ${name}.`)
  alone(folder, () => rmSync(path, { recursive: true, force: true }))
}
