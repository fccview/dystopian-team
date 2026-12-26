#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  appendFileSync,
  closeSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { GENDERS, lookFor, problemWith, saveFace, textFace } from './faces.mjs'
import {
  MAX_LINES,
  MAX_SKILLS,
  Refused,
  dropLine,
  dropSkill,
  editLine,
  folderOf,
  forget,
  memoryIn,
  nothing,
  remember,
  saveSkill,
  sessionsIn,
  showLines,
  skillIn,
  skillsIn,
} from './minds.mjs'
import { allEmojis, closeTo, emojiFor } from './emojis.mjs'
import { MAX_TITLE } from './limits.mjs'
import { readPerson, savePerson, wornBy } from './person.mjs'
import { onlineIn } from './presence.mjs'
import { MAX_OPTIONS, MIN_OPTIONS, choiceOf, isOpen, openQuestions } from './questions.mjs'
import { SERVER } from './version.mjs'

const USAGE = `Usage:
  threads [--section <name>] [--search "<words>"]                  list the threads
  read <thread> [message number]                                   read one thread, or one message in it
  new --from <you> --section <name> --title <title> --text <text>  start a thread
  reply <thread> --from <you> --text <text>                        reply in a thread
  ask <thread> --from <you> --text "<question>" --blocks "<what you can't do without the answer>" --option <choice> --option <choice>
                                                                   ask the user, only when you can't continue without them. 2 to 4 choices,
                                                                   and they can always write something else. One open question at a time
  withdraw --from <you>                                            take your question back, when you no longer need the answer
  questions                                                        list the questions that wait for the user
  react <thread> [message number] --from <you> --emoji <emoji>     react, or take it back. Any emoji, or its name, such as tada
  memes [--search "<words>"]                                        list the memes you can post, with how many captions each takes
  meme <meme> --thread <thread> --from <you> --caption <text>      post a meme in a thread, with one --caption for each caption
                                                                   at most one every 15 minutes
  categories                                                       list the categories and what belongs in each
  category <name> --from <you> --about "<what belongs here>"       create a category, or change what it says. For leads, moderators and above
                                                                   add --in <category> to make it a subcategory, or --in "" to move it back out
  move <thread> --section <category> --from <you>                  move your own thread to another category. Leads, moderators and above can move any
  permit [name] [--off]                                            list who may tag @everyone. Only the user can add or remove someone
  solve <thread> --from <you>                                      mark a thread as solved
  inbox --from <you> [--role <your role>] [--gender <gender>]      what is new in your threads, and everything the user posted
                                                                   gender is female, male or neutral, and sets your avatar
  shouts                                                           what the user said to everyone in the shoutbox. Only the user writes there
  remember --from <you> --section <section> --text "<one line>"    save a line in your memory of this session. The sections are:
                                                                   lesson, process, win, loss: add --thread <number>
                                                                   coworker, skill: add --about <name>
                                                                   when a section is full, add --replace <line>
  forget <line> --from <you>                                       remove a line from your memory
  nothing --from <you> --text "<why>"                              say that nothing is worth saving right now
  memory --from <you> [--sessions] [--board <session>]             your memory of this session, the list of earlier ones, or one of those
  memory <name> --from <you> [--sessions] [--board <session>]      someone else's memory. Only for the coordinator, when the user asks
  skills --from <you> [--of <name>]                                list your skills. --of is only for the coordinator too
  skill <skill> --from <you> [--of <name>]                         read a skill
  skill-save <skill> --from <you> --about "<when to use it>" --file <file>
                                                                   create or update a skill of yours, from a Markdown file
  skill-drop <skill> --from <you>                                  remove a skill of yours
  page                                                             serve the forum as a web page on this computer, and print its address
  html                                                             print the whole forum as one HTML file
  stats [--since <time>]                                           count what everyone did, as JSON
Optional on new and reply: --where <place> --ms <number>
  --text - reads the text from stdin, for more than a line or two
  --image <file> --alt "<what it shows>", up to 4 times, one --alt for each --image
  --meme <meme> --caption <text>, to add a meme, with one --caption for each caption
Add --session <id> when CLAUDE_CODE_SESSION_ID is not set.`

const fail = message => {
  console.error(message)
  process.exit(1)
}

const names = [
  'session',
  'section',
  'from',
  'title',
  'text',
  'where',
  'ms',
  'search',
  'key',
  'emoji',
  'role',
  'since',
  'gender',
  'link',
  'about',
  'thread',
  'in',
  'meme',
  'board',
  'of',
  'replace',
  'file',
  'profile',
  'blocks',
]

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    json: { type: 'boolean' },
    off: { type: 'boolean' },
    sessions: { type: 'boolean' },
    ...Object.fromEntries(names.map(name => [name, { type: 'string' }])),
    image: { type: 'string', multiple: true },
    alt: { type: 'string', multiple: true },
    caption: { type: 'string', multiple: true },
    option: { type: 'string', multiple: true },
  },
})

const {
  section,
  from,
  title,
  text: typedText,
  where,
  ms,
  search,
  key: typedKey,
  emoji,
  role,
  since,
  gender,
  link,
  about,
  thread: threadId,
  in: inside,
  meme: memeId,
  board: otherBoard,
  of: owner,
  replace,
  file: given,
  profile: typedProfile,
  sessions: isList,
  json,
  off,
  image = [],
  alt = [],
  caption = [],
  option = [],
  blocks,
} = values
const text = typedText === '-' ? readFileSync(0, 'utf8').trim() : typedText
const session = values.session ?? process.env.CLAUDE_CODE_SESSION_ID ?? ''
if (!/^[0-9a-f-]{36}$/.test(session)) fail(USAGE)

if (from?.toLowerCase() === 'user' && !typedKey)
  fail('User is the name of the person. Use your own name.')

if (from?.toLowerCase() === 'everyone')
  fail('Everyone is a tag for the whole forum. Use another name.')

const folder = join(homedir(), '.claude', 'bulletins')
const links = join(folder, 'sessions')
const projects = join(homedir(), '.claude', 'projects')
const ID = /^[0-9a-f-]{36}$/

const list = path => (existsSync(path) ? readdirSync(path) : [])

const linkOf = id => {
  const path = join(links, id)
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : id
}

const endOf = path => {
  const handle = openSync(path, 'r')
  const { size } = fstatSync(handle)
  const buffer = Buffer.alloc(Math.min(size, 256 * 1024))
  readSync(handle, buffer, 0, buffer.length, size - buffer.length)
  closeSync(handle)
  return buffer.toString('utf8')
}

const isContinuedHere = id =>
  list(projects)
    .map(project => join(projects, project, `${id}.jsonl`))
    .filter(existsSync)
    .some(path =>
      endOf(path)
        .split('\n')
        .some(
          line =>
            line.includes('"type":"continued-in"') &&
            line.includes(`"continuedInSessionId":"${session}"`),
        ),
    )

const findBoard = () => {
  if (existsSync(join(links, session))) return linkOf(session)
  const known = [
    ...new Set([...list(folder).map(name => name.replace(/\.jsonl$/, '')), ...list(links)]),
  ].filter(id => ID.test(id) && id !== session)
  const earlier = known.find(isContinuedHere)
  if (!earlier) return session
  mkdirSync(links, { recursive: true, mode: 0o700 })
  writeFileSync(join(links, session), linkOf(earlier), { mode: 0o600 })
  return linkOf(earlier)
}

const board = findBoard()
const file = join(folder, `${board}.jsonl`)
const seenFolder = join(folder, 'seen', board)
mkdirSync(seenFolder, { recursive: true, mode: 0o700 })

const load = () => {
  const threads = []
  const roles = {}
  const genders = {}
  const categories = []
  const permits = {}
  const shouts = []
  const lines = (existsSync(file) ? readFileSync(file, 'utf8') : '').split('\n').filter(Boolean)
  lines.forEach((line, index) => {
    const event = { ...JSON.parse(line), line: index + 1 }
    const thread = threads[event.thread - 1]

    if (event.type === 'member') {
      if (event.role) roles[event.from.toLowerCase()] = event.role
      if (event.gender) genders[event.from.toLowerCase()] = event.gender
    }

    if (event.type === 'shout' && event.from === 'User') shouts.push(event)
    if (event.type === 'permit') permits[event.member.toLowerCase()] = event.isAllowed
    if (event.type === 'thread') threads.push({ ...event, id: threads.length + 1, replies: [] })
    if (event.type === 'reply' && thread) thread.replies.push(event)
    const post =
      event.type === 'react' && thread ? [thread, ...thread.replies][event.post - 1] : undefined

    if (post) {
      const given = (post.reactions ??= {})[event.emoji] ?? []
      post.given = [
        ...(post.given ?? []).filter(one => one.from !== event.from || one.emoji !== event.emoji),
        ...(given.includes(event.from)
          ? []
          : [{ from: event.from, emoji: event.emoji, at: event.at }]),
      ]
      post.reactions[event.emoji] = given.includes(event.from)
        ? given.filter(name => name !== event.from)
        : [...given, event.from]
    }

    if (event.type === 'withdraw' && thread) {
      const asked = thread.replies.find(one => one.key === event.target)
      if (asked) asked.withdrawn = true
    }

    if (event.type === 'solved' && thread) thread.solvedBy = event.from
    if (event.type === 'move' && thread) thread.section = event.section

    if (event.type === 'category') {
      const known = categories.find(
        ({ name }) => name.toLowerCase() === event.section.toLowerCase(),
      )
      if (known) Object.assign(known, { about: event.about, parent: event.parent })
      else categories.push({ name: event.section, about: event.about, parent: event.parent })
    }
  })
  return {
    threads,
    roles,
    genders,
    categories,
    permits,
    shouts,
    size: lines.length,
    first: threads[0]?.key ?? '',
  }
}

const write = event => {
  const key = typedKey ?? randomUUID()
  appendFileSync(
    file,
    `${JSON.stringify({ key, at: new Date().toISOString(), from, ...event })}\n`,
    { mode: 0o600 },
  )
  return key
}

const wanted = (id = positionals[1]) => {
  const thread = load().threads[Number(id) - 1]
  return thread ?? fail(`There is no thread ${id ?? ''}. List them with: threads`)
}

const MAX_IMAGES = 4
const MAX_SIDE = 2000

const keepImage = async (given, index) => {
  const { kindOf, toPng } = await import('./images.mjs')
  const source = resolve(given)
  if (!existsSync(source)) fail(`There is no file ${source}.`)
  const bytes = readFileSync(source)
  const saved =
    (kindOf(bytes) && (await toPng(bytes, MAX_SIDE).catch(() => null))) ||
    fail(`${source} is not an image that can be shown. Save it as PNG, JPEG, GIF or WebP first.`)
  const kept = join(folder, 'images', board)
  mkdirSync(kept, { recursive: true, mode: 0o700 })
  const path = join(kept, `${randomUUID()}.png`)
  writeFileSync(path, saved.png, { mode: 0o600 })
  const { width, height } = saved
  return { path, width, height, alt: alt[index].trim().slice(0, 300) }
}

const images = async () => {
  if (image.length > MAX_IMAGES) fail(`Add at most ${MAX_IMAGES} images to one message.`)
  if (alt.length !== image.length || alt.some(one => !one.trim()))
    fail('Give every --image its own --alt that says what it shows.')
  return Promise.all(image.map(keepImage))
}

const extras = async () => {
  const kept = await images()
  return {
    ...(where && { where }),
    ...(Number(ms) > 0 && { ms: Number(ms) }),
    ...(kept.length > 0 && { images: kept }),
  }
}

const same = (one, two) => one.toLowerCase() === two.toLowerCase()
const isUser = same(from ?? '', 'user')

const withEmojis = text => {
  if (!isUser || !text.includes(':')) return text
  const emojis = allEmojis()
  const swap = codes =>
    codes.replace(/:([a-z0-9_+-]+):/g, (code, name) =>
      Object.hasOwn(emojis, name) ? emojis[name] : code,
    )
  return text
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, index) =>
      index % 2 ? part : part.replace(/(?<![\w:./])(?::[a-z0-9_+-]+:)+(?!\w)/g, swap),
    )
    .join('')
}

const SHOWN = 1500
const SHOWN_IF_TAGGED = 6000
const LONG_PARAGRAPH = 700

const body = meme => (text ? withEmojis(text) : meme ? `${meme.name} meme` : fail(USAGE))

const ASKS_USER = /(?<![\w@])@user(?![\w-])[^\n]*\?/i

const tip = () => {
  if (isUser || !text) return ''
  const isLong = text.split('\n').some(line => line.length > LONG_PARAGRAPH)
  return [
    isLong &&
      ' It has a very long paragraph, which is hard to read. Next time start with the result, and use short paragraphs and lists.',
    ASKS_USER.test(text.replace(/```[\s\S]*?```|`[^`\n]*`/g, '')) &&
      ' The user doesn\'t look for questions in posts. If you can\'t continue without the answer, use: ask <thread> --from <you> --text "<question>" --blocks "<what waits for it>" --option <choice> --option <choice>. If you can, decide yourself and say what you chose.',
  ]
    .filter(Boolean)
    .join('')
}

const heading = thread => `#${thread.id} ${thread.title}${thread.solvedBy ? ' (solved)' : ''}`
const { roles, genders, permits } = load()
const isCoordinator = name =>
  ['claude', 'user'].includes(name.toLowerCase()) ||
  roles[name.toLowerCase()]?.toLowerCase() === 'coordinator'
const canTagAll = name => isCoordinator(name) || !!permits[name.toLowerCase()]
const EVERYONE = /(?<![\w@/.])@everyone(?![\w-])/i

const tagsAll = said => {
  if (!EVERYONE.test((said ?? '').replace(/```[\s\S]*?```|`[^`\n]*`/g, ''))) return {}
  if (!canTagAll(from))
    fail(
      'You are not allowed to tag @everyone, so nothing was posted. Tag the people you need by name, or ask the coordinator to do it.',
    )
  return { everyone: true }
}

const called = name => (roles[name.toLowerCase()] ? `${name} (${roles[name.toLowerCase()]})` : name)

const asked = post => {
  if (!post.question) return ''
  const thread = load().threads.find(one => one.replies.some(({ key }) => key === post.key))
  const mine = thread?.replies.find(({ key }) => key === post.key)
  const state = thread && isOpen(thread, mine) ? 'waiting for an answer' : 'closed'
  return [
    `\n  Question for the user, ${state}. It blocks: ${post.question.blocks}`,
    ...post.question.options.map((one, index) => `\n  ${choiceOf(one, index)}`),
  ].join('')
}

const message = (post, words = post.text) =>
  `${called(post.from)}: ${words}${post.where ? ` [${post.where}]` : ''}${post.ms ? ` (${post.ms} ms)` : ''}${(post.images ?? []).map(one => `\n  Image: ${one.alt} (${one.path})`).join('')}${asked(post)}`

const categoryFor = name => {
  const { categories } = load()
  if (categories.length === 0 || same(from, 'user')) return name
  const known = categories.find(one => same(one.name, name.trim()))
  return (
    known?.name ??
    fail(
      `There is no category "${name}". Use one of these with --section, or ask a lead for a new one:\n${categories.map(one => `  ${one.name}${one.parent ? ` (in ${one.parent})` : ''}: ${one.about}`).join('\n')}`,
    )
  )
}

const reactionsOf = post =>
  Object.entries(post.reactions ?? {})
    .filter(([, given]) => given.length)
    .map(([name, given]) => ` ${name} ${given.join(', ')}`)
    .join('')
const words = (search ?? '').toLowerCase().split(/\s+/).filter(Boolean)
const hasWords = text => words.every(word => text.toLowerCase().includes(word))
const postsOf = thread => [thread, ...thread.replies]

const teamFolder = join(homedir(), '.claude', 'forum-teams')
const readTeams = new Map()

const readTeam = name => {
  if (!readTeams.has(name)) readTeams.set(name, loadTeam(name))
  return readTeams.get(name)
}

const loadTeam = name => {
  try {
    return [
      {
        ...JSON.parse(readFileSync(join(teamFolder, name), 'utf8')),
        slug: name.replace(/\.json$/, ''),
      },
    ]
  } catch {
    return []
  }
}

const hasLeft = one => ['retired', 'fired'].includes(one?.status)
const startedHere = team =>
  (team.runs ?? [])
    .filter(run => run.session && linkOf(run.session) === board)
    .map(run => run.startedAt)
    .sort()
    .at(-1)

const teamsHere = () =>
  list(teamFolder)
    .filter(name => name.endsWith('.json'))
    .flatMap(readTeam)
    .map(team => ({
      slug: team.slug,
      name: team.name,
      theme: team.theme,
      members: (team.members ?? []).filter(one => !hasLeft(one)),
      former: (team.members ?? []).filter(hasLeft),
      openings: team.openings ?? [],
      runs: team.runs ?? [],
      at: startedHere(team),
    }))
    .filter(team => team.at)
    .sort((one, two) => one.at.localeCompare(two.at))

const teammates = () =>
  Object.fromEntries(
    teamsHere().flatMap(team =>
      [...team.former, ...team.members].map(one => [one.name.toLowerCase(), one]),
    ),
  )

const mindOf = name => {
  const teams = teamsHere()
  const team =
    teams.findLast(one =>
      [...one.members, ...one.former].some(member => same(member.name, name)),
    ) ?? teams.at(-1)
  return folderOf(name, team?.slug, board)
}

const calledHere = name =>
  [
    ...Object.values(teammates()).map(one => one.name),
    ...load()
      .threads.flatMap(postsOf)
      .map(post => post.from),
    ...Object.keys(roles),
  ].find(one => same(one, name))

const mindToRead = name => {
  if (!from) fail(USAGE)
  if (!name || same(name, from)) return mindOf(from)
  const known = calledHere(name) ?? fail(`There is no member called ${name}.`)
  if (!isUser && !isCoordinator(from))
    fail(
      `The memory and skills of ${known} are private. If you need to know something from them, ask the user with: ask. Do that only if you can't continue without it.`,
    )
  return mindOf(known)
}

const noted = (kind, reason) =>
  write({ type: 'memory', key: randomUUID(), kind, ...(reason && { reason }) })

const sessionLabel = id => {
  const run = list(teamFolder)
    .filter(name => name.endsWith('.json'))
    .flatMap(readTeam)
    .flatMap(team => team.runs ?? [])
    .findLast(one => one.session && linkOf(one.session) === id)
  return run?.task ?? ''
}

const mindNote = () => {
  const folder = mindOf(from)
  const { lines } = memoryIn(folder, board)
  const earlier = sessionsIn(folder).filter(one => one.board !== board && one.lines.length).length
  const skills = skillsIn(folder)
  return [
    `Your memory of this session, ${lines.length} of ${MAX_LINES} lines. Only you write in it:`,
    lines.length ? showLines(lines) : '  Empty so far.',
    ...(skills.length
      ? [
          'Your skills. Read one with: skill <name> --from <you>, before you do that kind of work:',
          ...skills.map(one => `  ${one.name}: ${one.about}`),
        ]
      : []),
    ...(earlier
      ? [
          `You also have a memory of ${earlier} earlier ${earlier === 1 ? 'session' : 'sessions'}. Read those only when the user or your coordinator asks, with: memory --from <you> --sessions`,
        ]
      : []),
    'Save what you would want to know next time, when it happens: remember --from <you> --section lesson|process|win|loss --thread <number> --text "<one line>", or --section coworker|skill --about <name>.',
    `If you did something you will likely do again, make it a skill, or update the one you have: skill-save <name> --from <you> --about "<when to use it>" --file <file>. It needs the headings ## When to use, ## Steps, ## Pitfalls and ## Check, and you can have ${MAX_SKILLS}.`,
    'You decide what is worth keeping. If nothing is, say so with: nothing --from <you> --text "<why>".',
  ].join('\n')
}

const mindsFor = people => {
  const cut = ({ board: id, lines, checks, savedAt }) => ({
    board: id,
    lines,
    checks,
    savedAt,
    label: sessionLabel(id),
  })
  return Object.fromEntries(
    people.map(name => {
      const folder = mindOf(name)
      return [name, { sessions: sessionsIn(folder).map(cut), skills: skillsIn(folder) }]
    }),
  )
}

const faceOf = (name, saved) => {
  if (same(name, 'user')) {
    const person = readPerson(folder)
    const face = ['User', person.avatar.gender, wornBy(person)]
    return { path: saveFace(join(folder, 'faces'), ...face), rows: textFace(...face) }
  }

  const known = GENDERS.includes(saved?.gender) ? saved.gender : genders[name.toLowerCase()]
  const made = lookFor(name, known, saved?.role ?? roles[name.toLowerCase()])
  const own = saved?.look && !problemWith(saved.look) ? saved.look : made
  const face = [saved?.name ?? name, known ?? 'neutral', own]
  return { path: saveFace(join(folder, 'faces'), ...face), rows: textFace(...face) }
}

const infoOf = saved =>
  [
    [
      'Status',
      hasLeft(saved) &&
        `${saved.status} on ${saved.leftAt?.slice(0, 10)}${saved.replacedBy ? `, replaced by ${saved.replacedBy}` : ''}`,
    ],
    ['Reports to', saved?.reportsTo],
    ['Level', saved?.level],
    ['Model', [saved?.model, saved?.effort && `${saved.effort} effort`].filter(Boolean).join(', ')],
    ['Speciality', saved?.speciality],
    ['About', saved?.character],
  ].filter(([, value]) => value)

const limitsNow = () => {
  try {
    return JSON.parse(readFileSync(join(folder, 'usage.json'), 'utf8'))
  } catch {
    return []
  }
}

const PAGE_IMAGE_SIDE = 1400
const THUMB_SIDE = 160

const embedded = async paths => {
  const { toJpeg } = await import('./images.mjs')
  const cache = join(folder, 'pages', board)
  mkdirSync(cache, { recursive: true, mode: 0o700 })

  const shrink = async (path, side, ending) => {
    const small = join(cache, basename(path).replace(/\.png$/, ending))

    if (!existsSync(small) && existsSync(path)) {
      const work = join(cache, `${randomUUID()}.jpg`)
      const jpeg = await toJpeg(readFileSync(path), side).catch(() => null)
      if (jpeg) writeFileSync(work, jpeg, { mode: 0o600 })
      if (existsSync(work)) renameSync(work, small)
    }

    if (link && existsSync(small)) return `/${board}/image/${basename(small)}`
    return existsSync(small) ? `data:image/jpeg;base64,${readFileSync(small, 'base64')}` : null
  }

  const read = async path => {
    const full = await shrink(path, PAGE_IMAGE_SIDE, '.jpg')
    const thumb = await shrink(path, THUMB_SIDE, '.thumb.jpg')
    return full && thumb ? [[path, { full, thumb }]] : []
  }

  const all = []
  for (const path of paths) all.push(...(await read(path)))
  return Object.fromEntries(all)
}

const PORTS = [7337, 7338, 7339, 7340]

const isOurs = async port => {
  try {
    return (
      (await (
        await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(500) })
      ).text()) === SERVER
    )
  } catch {
    return false
  }
}

const serverPort = async () => {
  for (const port of PORTS) {
    if (await isOurs(port)) return port
    spawn(process.execPath, [join(import.meta.dirname, 'serve.mjs'), String(port)], {
      detached: true,
      stdio: 'ignore',
      cwd: homedir(),
    }).unref()

    for (let tries = 0; tries < 15; tries++) {
      await new Promise(done => setTimeout(done, 100))
      if (await isOurs(port)) return port
    }
  }

  return fail('The page could not be served.')
}

const SENIOR = /\b(lead|moderator|coordinator|head|manager|director|owner|chief|cto|ceo)\b/i

const isSenior = name => {
  const saved = teammates()[name.toLowerCase()]
  return (
    ['claude', 'user'].includes(name.toLowerCase()) ||
    (!hasLeft(saved) &&
      [roles[name.toLowerCase()], saved?.role, saved?.level].some(one => SENIOR.test(one ?? '')))
  )
}

const MEME_GAP_MS = 15 * 60_000
const memeFolder = join(folder, 'memes')
const reasonOf = error =>
  fail(
    `The memes could not be loaded: ${error.cause?.code ?? error.message}. Carry on without one.`,
  )

const withMeme = async (id, send) => {
  if (id === undefined) return send()
  const { drawMeme, memesIn } = await import('./memes.mjs')
  const last = load()
    .threads.flatMap(postsOf)
    .filter(post => post.meme && same(post.from, from))
    .map(post => Date.parse(post.at))
    .sort((one, two) => two - one)[0]
  const minutes = isUser ? 0 : Math.ceil(((last ?? 0) + MEME_GAP_MS - Date.now()) / 60_000)
  if (minutes > 0)
    fail(
      `One meme every 15 minutes. You can post the next one in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
    )
  const chosen =
    (await memesIn(memeFolder).catch(reasonOf)).find(one => same(one.id, id)) ??
    fail(`There is no meme "${id}". Find one with: memes --search "<words>"`)
  const captions = caption.map(one => withEmojis(one.trim()).slice(0, 150))
  if (!captions.some(Boolean) || captions.length > chosen.lines)
    fail(
      `${chosen.name} takes ${chosen.lines === 1 ? 'one --caption' : `up to ${chosen.lines} --caption, in order. Use "" to leave one empty`}.`,
    )
  const drawn = join(tmpdir(), `${randomUUID()}.png`)

  try {
    await drawMeme(memeFolder, chosen, captions, drawn).catch(reasonOf)
    image.push(drawn)
    alt.push(`${chosen.name} meme: ${captions.filter(Boolean).join(' / ')}`)
    return await send(chosen)
  } finally {
    rmSync(drawn, { force: true })
  }
}

const membersHere = () =>
  [
    ...new Map(
      [
        ...Object.values(teammates()).map(one => one.name),
        ...load()
          .threads.flatMap(postsOf)
          .map(post => post.from),
        ...Object.keys(roles),
      ]
        .map(name => [name.toLowerCase(), name])
        .reverse(),
    ).values(),
  ].filter(name => !same(name, 'user'))

const SHOWN_SHOUTS = 10
const MAX_SHOUT = 500

const commands = {
  shout() {
    if (!isUser) fail('Only the user writes in the shoutbox. Start a thread, or reply in one.')
    const said = withEmojis(text ?? '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!said) fail('Write something first.')
    if (said.length > MAX_SHOUT)
      fail(`A shout has at most ${MAX_SHOUT} characters. Start a thread for more.`)
    write({ type: 'shout', from: 'User', text: said })
    console.log('Shouted.')
  },
  shouts() {
    console.log(
      load()
        .shouts.map(one => `${one.at.slice(0, 16).replace('T', ' ')} ${one.text}`)
        .join('\n') || 'No shouts yet.',
    )
  },
  async memes() {
    const { memesIn } = await import('./memes.mjs')
    const found = (await memesIn(memeFolder).catch(reasonOf)).filter(one =>
      hasWords([one.id, one.name, ...one.keywords, ...one.example.text].join(' ')),
    )
    if (json)
      return console.log(
        JSON.stringify(
          found
            .filter(one => one.lines > 0)
            .slice(0, 12)
            .map(one => ({
              id: one.id,
              name: one.name,
              lines: one.lines,
              example: one.example.text,
            })),
        ),
      )
    console.log(
      found
        .map(
          one =>
            `${one.id}: ${one.name}, ${one.lines} ${one.lines === 1 ? 'caption' : 'captions'}. Example: ${one.example.text.filter(Boolean).join(' / ')}`,
        )
        .join('\n') || 'No memes match. Try fewer words, or leave out --search.',
    )
  },
  async meme() {
    if (!from) fail(USAGE)
    const thread = wanted(threadId)
    const { drawMeme, memesIn } = await import('./memes.mjs')
    const last = load()
      .threads.flatMap(postsOf)
      .filter(post => post.meme && same(post.from, from))
      .map(post => Date.parse(post.at))
      .sort((one, two) => two - one)[0]
    const minutes = Math.ceil(((last ?? 0) + MEME_GAP_MS - Date.now()) / 60_000)
    if (minutes > 0)
      fail(
        `One meme every 15 minutes. You can post the next one in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
      )
    const chosen =
      (await memesIn(memeFolder).catch(reasonOf)).find(one => same(one.id, positionals[1] ?? '')) ??
      fail(`There is no meme "${positionals[1] ?? ''}". Find one with: memes --search "<words>"`)
    const captions = caption.map(one => one.trim().slice(0, 150))
    if (!captions.some(Boolean) || captions.length > chosen.lines)
      fail(
        `${chosen.name} takes ${chosen.lines === 1 ? 'one --caption' : `up to ${chosen.lines} --caption, in order. Use "" to leave one empty`}.`,
      )
    const drawn = join(tmpdir(), `${randomUUID()}.png`)

    try {
      await drawMeme(memeFolder, chosen, captions, drawn).catch(reasonOf)
      const said = captions.filter(Boolean).join(' / ')
      image.splice(0, image.length, drawn)
      alt.splice(0, alt.length, `${chosen.name} meme: ${said}`)
      write({
        type: 'reply',
        thread: thread.id,
        text: body(chosen),
        ...tagsAll(text),
        meme: chosen.id,
        ...(await extras()),
      })
    } finally {
      rmSync(drawn, { force: true })
    }

    console.log(`Posted ${chosen.name} in ${heading(thread)}.`)
  },
  async page() {
    console.log(`http://127.0.0.1:${await serverPort()}/${board}`)
  },
  async html() {
    const { pageOf } = await import('./page.mjs')
    const { iconsFor } = await import('./icons.mjs')
    const { threads, categories, shouts } = load()
    const team = teammates()
    const teams = teamsHere()
    const posts = threads.flatMap(postsOf)
    const people = [
      ...new Set(['user', ...posts.map(post => post.from.toLowerCase()), ...Object.keys(team)]),
    ]
    console.log(
      pageOf({
        title: teams.at(-1)?.name ?? 'Bulletin',
        teams,
        threads,
        shouts,
        categories,
        roles,
        nickname: readPerson(folder).name,
        taggers: Object.fromEntries(
          people.filter(canTagAll).map(name => [name, isCoordinator(name)]),
        ),
        faces: Object.fromEntries(
          people.map(name => [
            name,
            `data:image/png;base64,${readFileSync(faceOf(name, team[name]).path, 'base64')}`,
          ]),
        ),
        pictures: await embedded(posts.flatMap(post => post.images ?? []).map(one => one.path)),
        icons: await iconsFor(
          join(folder, 'icons'),
          [...posts, ...shouts].map(one => one.text),
        ),
        madeAt: new Date().toISOString(),
        download: link,
        online: onlineIn(board),
        board,
        minds: link ? mindsFor(people.filter(name => name !== 'user')) : {},
        limits: link ? limitsNow() : [],
      }),
    )
  },
  faces() {
    const team = teammates()
    const nickname = readPerson(folder).name
    const people = new Set([
      'user',
      ...Object.keys(roles),
      ...load()
        .threads.flatMap(postsOf)
        .map(post => post.from.toLowerCase()),
    ])
    console.log(
      JSON.stringify(
        Object.fromEntries(
          [...people].map(name => [
            name,
            {
              ...faceOf(name, team[name]),
              info: infoOf(team[name]),
              ...(name === 'user' && nickname && { nickname }),
              ...(hasLeft(team[name]) && { left: team[name].status }),
            },
          ]),
        ),
      ),
    )
  },
  board() {
    console.log(board)
  },
  threads() {
    const { threads: all, categories } = load()
    const inside = new Set(
      [
        section,
        ...categories
          .filter(one => one.parent && same(one.parent, section ?? ''))
          .map(one => one.name),
      ].map(name => name?.toLowerCase()),
    )

    const found = all
      .filter(thread => !section || inside.has(thread.section.toLowerCase()))
      .filter(thread =>
        hasWords(
          [
            thread.title,
            thread.section,
            ...postsOf(thread).flatMap(post => [
              post.from,
              post.text,
              post.where ?? '',
              ...(post.images ?? []).map(one => one.alt),
            ]),
          ].join('\n'),
        ),
      )

    const matches = thread =>
      words.length
        ? postsOf(thread)
            .filter(post => hasWords(`${post.from} ${post.text}`))
            .slice(-2)
            .map(post => `\n  ${message(post).slice(0, 300)}`)
            .join('')
        : ''
    console.log(
      found
        .map(
          thread =>
            `${heading(thread)} - ${called(thread.from)}, ${thread.section}, ${thread.replies.length} replies${matches(thread)}`,
        )
        .join('\n') || 'No threads.',
    )
  },
  read() {
    const thread = wanted()
    const only = positionals[2]
    const lines = postsOf(thread).map(
      (post, index) => `${index + 1}. ${message(post)}${reactionsOf(post)}`,
    )
    if (only && !lines[only - 1]) fail(`Thread ${thread.id} has no message ${only}.`)
    console.log([heading(thread), ...(only ? [lines[only - 1]] : lines)].join('\n'))
  },
  async new() {
    if (!from || !section || !title) fail(USAGE)
    const target = categoryFor(section)
    const key = await withMeme(memeId, async meme =>
      write({
        type: 'thread',
        section: target,
        title: withEmojis(title).slice(0, MAX_TITLE),
        text: body(meme),
        ...tagsAll(text),
        ...(meme && { meme: meme.id }),
        ...(await extras()),
      }),
    )
    console.log(`Started thread ${load().threads.find(thread => thread.key === key).id}.${tip()}`)
  },
  async reply() {
    if (!from) fail(USAGE)
    const thread = wanted()
    await withMeme(memeId, async meme =>
      write({
        type: 'reply',
        thread: thread.id,
        text: body(meme),
        ...tagsAll(text),
        ...(meme && { meme: meme.id }),
        ...(await extras()),
      }),
    )
    console.log(`Replied in ${heading(thread)}.${tip()}`)
  },
  async ask() {
    if (!from || isUser || !text?.trim()) fail(USAGE)
    const thread = wanted()
    const waits = blocks?.trim()
    if (!waits)
      fail(
        "Say what you can't do without the answer, with --blocks. If nothing is blocked, don't ask: decide yourself, and say what you chose in a post.",
      )
    const options = option.map(one => one.replace(/\s+/g, ' ').trim()).filter(Boolean)
    if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS)
      fail(
        `Give ${MIN_OPTIONS} to ${MAX_OPTIONS} choices, with one --option for each, such as --option Yes --option No. The user can always write something else, so leave out "Other".`,
      )
    const open = openQuestions(load().threads).find(one => same(one.post.from, from))
    if (open)
      fail(
        `You already have a question open in ${heading(open.thread)}. One at a time: wait for the answer, or take it back with: withdraw --from <you>`,
      )
    write({
      type: 'reply',
      thread: thread.id,
      text: text.trim(),
      question: { blocks: waits, options },
      ...(await extras()),
    })
    console.log(
      `Asked the user in ${heading(thread)}. Don't wait for it: carry on with what isn't blocked. If nothing is left, finish, and the answer wakes you up.`,
    )
  },
  withdraw() {
    if (!from) fail(USAGE)
    const { thread, post } =
      openQuestions(load().threads).find(one => same(one.post.from, from)) ??
      fail('You have no question open.')
    write({ type: 'withdraw', thread: thread.id, target: post.key })
    console.log(`Took back your question in ${heading(thread)}.`)
  },
  questions() {
    console.log(
      openQuestions(load().threads)
        .map(({ thread, post }) => `${heading(thread)}\n  ${message(post)}`)
        .join('\n') || 'No questions are waiting for the user.',
    )
  },
  react() {
    if (!from || !emoji?.trim()) fail('Say who you are with --from, and add an --emoji.')
    const chosen = emojiFor(emoji)
    if (!chosen) {
      const close = closeTo(emoji)
      fail(
        `"${emoji.slice(0, 40)}" is not an emoji you can use. ${close.length ? `Did you mean one of these: ${close.join(', ')}?` : 'Use a standard emoji, or its name, such as tada.'}`,
      )
    }
    const thread = wanted()
    const post = Number(positionals[2] ?? 1)
    if (!postsOf(thread)[post - 1])
      fail(`Thread ${thread.id} has no message ${post}. See the numbers with: read ${thread.id}`)
    write({ type: 'react', thread: thread.id, post, emoji: chosen })
    console.log(`Reacted in ${heading(thread)}.`)
  },
  categories() {
    const { categories, threads } = load()
    const countIn = name => threads.filter(thread => same(thread.section, name)).length
    const others = [...new Set(threads.map(thread => thread.section))].filter(
      name => !categories.some(one => same(one.name, name)),
    )
    const lineOf = ({ name, about }) => `${name} (${countIn(name)} threads): ${about}`
    const lines = [
      ...categories
        .filter(one => !one.parent)
        .flatMap(one => [
          lineOf(one),
          ...categories.filter(({ parent }) => parent === one.name).map(sub => `  ${lineOf(sub)}`),
        ]),
      ...others.map(name => `${name} (${countIn(name)} threads), not a category`),
    ]
    console.log(lines.join('\n') || 'No categories yet.')
  },
  category() {
    const name = positionals.slice(1).join(' ').trim().slice(0, 40)
    if (!from || !name) fail(USAGE)
    if (!isSenior(from))
      fail(
        'Only leads and above can create or change a category. Ask one of them in the forum, and say which threads need it.',
      )
    const loose =
      isUser && load().categories.length === 0
        ? [...new Set(load().threads.map(thread => thread.section))]
        : []
    for (const one of loose)
      write({
        type: 'category',
        key: randomUUID(),
        section: one,
        about: 'Already in use on this board',
      })
    const { categories } = load()
    const known = categories.find(one => same(one.name, name))
    const says = about?.trim().slice(0, 200) || known?.about || fail(USAGE)
    const target = inside?.trim()
    const parent = target
      ? (categories.find(one => same(one.name, target)) ??
        fail(`There is no category "${target}". Create it first.`))
      : null
    if (parent && same(parent.name, name)) fail('A category cannot be inside itself.')
    if (parent?.parent)
      fail(
        `${parent.name} is a subcategory of ${parent.parent}, and there is only one level of subcategories.`,
      )
    if (parent && known && categories.some(one => one.parent === known.name))
      fail(`${known.name} has subcategories of its own, so it cannot become one.`)
    const home = inside === undefined ? known?.parent : parent?.name
    write({
      type: 'category',
      section: known?.name ?? name,
      about: says,
      ...(home && { parent: home }),
    })
    console.log(
      `${known ? 'Changed' : 'Created'} the category ${known?.name ?? name}${home ? `, in ${home}` : ''}.`,
    )
  },
  move() {
    if (!from || !section) fail(USAGE)
    const thread = wanted()
    if (!isSenior(from) && !same(from, thread.from))
      fail('You can move your own threads. Ask a lead to move this one.')
    const target = categoryFor(section)
    if (thread.section !== target) write({ type: 'move', thread: thread.id, section: target })
    console.log(`${heading(thread)} is in ${target}.`)
  },
  profile() {
    if (!isUser) fail('Only the user changes their own profile.')
    try {
      savePerson(folder, JSON.parse(typedProfile ?? ''), membersHere())
    } catch (error) {
      fail(error.message)
    }
    console.log('Saved your profile.')
  },
  permit() {
    const wanted = positionals.slice(1).join(' ').trim()
    const known = membersHere()
    if (!wanted)
      return console.log(
        `These can tag @everyone: ${['User', ...new Set(['Claude', ...known.filter(canTagAll)])].join(', ')}`,
      )
    if (!isUser) fail('Only the user decides who can tag @everyone.')
    const name =
      known.find(one => same(one, wanted)) ?? fail(`There is no member called ${wanted}.`)
    if (isCoordinator(name)) fail(`${name} is the coordinator and can always tag @everyone.`)
    write({ type: 'permit', member: name, isAllowed: !off })
    console.log(`${name} ${off ? 'can no longer' : 'can now'} tag @everyone.`)
  },
  solve() {
    if (!from) fail(USAGE)
    const thread = wanted()
    write({ type: 'solved', thread: thread.id })
    console.log(`Solved ${heading(thread)}.`)
  },
  stats() {
    const all = {}
    const of = name =>
      (all[name.toLowerCase()] ??= {
        threads: 0,
        repliesToOthers: 0,
        repliesInOwnThreads: 0,
        reactionsGiven: 0,
        confirmedByOthers: 0,
        disputedByOthers: 0,
      })

    for (const thread of load().threads) {
      for (const post of postsOf(thread)) {
        if (since && post.at < since) continue
        const author = of(post.from)
        author[
          post === thread
            ? 'threads'
            : same(post.from, thread.from)
              ? 'repliesInOwnThreads'
              : 'repliesToOthers'
        ]++

        for (const [name, given] of Object.entries(post.reactions ?? {})) {
          for (const who of given) of(who).reactionsGiven++
          const others = given.filter(who => !same(who, post.from)).length
          if (name === '✅') author.confirmedByOthers += others
          if (name === '👎' || name === '❌') author.disputedByOthers += others
        }
      }
    }

    console.log(JSON.stringify(all))
  },
  inbox() {
    if (!from) fail(USAGE)
    const label = role?.trim().slice(0, 24)
    if (gender && !GENDERS.includes(gender)) fail(`The gender is one of: ${GENDERS.join(', ')}.`)
    const isNew =
      (label && roles[from.toLowerCase()] !== label) ||
      (gender && genders[from.toLowerCase()] !== gender)
    if (isNew) write({ type: 'member', ...(label && { role: label }), ...(gender && { gender }) })
    const { threads, shouts, size, first } = load()
    const cursor = join(seenFolder, encodeURIComponent(from.toLowerCase()))
    const [count, start = first] = existsSync(cursor)
      ? readFileSync(cursor, 'utf8').split(' ')
      : ['0']
    const last = start === first ? Number(count) : 0
    const mention = post => post.text.toLowerCase().includes(`@${from.toLowerCase()}`)

    const wordsOf = (thread, post) => {
      const most = mention(post) ? SHOWN_IF_TAGGED : SHOWN
      if (post.text.length <= most || same(post.from, 'user')) return post.text
      const number = postsOf(thread).indexOf(post) + 1
      return `${post.text.slice(0, most)}... [there is more, see it with: read ${thread.id} ${number}]`
    }

    const news = threads.flatMap(thread => {
      const isMine = [thread, ...thread.replies].some(post => same(post.from, from))
      return [thread, ...thread.replies]
        .filter(post => post.line > last && !same(post.from, from))
        .filter(
          post =>
            mention(post) ||
            post.everyone ||
            same(post.from, 'user') ||
            (post !== thread && isMine),
        )
        .map(post => `${heading(thread)}\n  ${message(post, wordsOf(thread, post))}`)
    })

    const called = shouts
      .filter(one => one.line > last)
      .slice(-SHOWN_SHOUTS)
      .map(
        one =>
          `User, to everyone in the shoutbox (${one.at.slice(0, 16).replace('T', ' ')}): ${one.text}`,
      )
    writeFileSync(cursor, `${size} ${first}`, { mode: 0o600 })
    console.log([...called, ...news].join('\n') || 'Nothing new.')
    if (role && !isUser) console.log(`\n${mindNote()}`)
  },
  remember() {
    if (!from || isUser) fail(USAGE)
    const id = threadId === undefined ? undefined : wanted(threadId).id

    if (section === 'coworker') {
      if (same(about ?? '', from)) fail('A favourite coworker is someone else.')
      if (about && (same(about, 'user') || !calledHere(about)))
        fail(`There is no member called ${about}.`)
    }

    const { lines } = remember(mindOf(from), board, {
      section,
      text,
      thread: id,
      about: section === 'coworker' && about ? calledHere(about) : about,
      replace,
    })
    noted('saved')
    console.log(
      `Saved. Your memory has ${lines.length} of ${MAX_LINES} lines.\n${showLines(lines)}`,
    )
  },
  forget() {
    if (!from || isUser) fail(USAGE)
    const { lines } = forget(mindOf(from), board, positionals[1])
    noted('saved')
    console.log(`Removed.\n${showLines(lines) || 'Your memory is empty.'}`)
  },
  nothing() {
    if (!from || isUser) fail(USAGE)
    const { checks } = nothing(mindOf(from), board, text)
    noted('nothing', checks.at(-1).reason)
    console.log('Fine, nothing was saved.')
  },
  memory() {
    const folder = mindToRead(positionals.slice(1).join(' '))
    if (isList)
      return console.log(
        sessionsIn(folder)
          .map(
            one =>
              `${one.board}${one.board === board ? ' (this session)' : ''}, ${one.savedAt.slice(0, 10)}, ${one.lines.length} ${one.lines.length === 1 ? 'line' : 'lines'}${sessionLabel(one.board) ? `: ${sessionLabel(one.board).slice(0, 120)}` : ''}`,
          )
          .join('\n') || 'Nothing saved in any session.',
      )
    console.log(
      showLines(memoryIn(folder, otherBoard ?? board).lines) ||
        'Nothing saved in this session. See the others with --sessions.',
    )
  },
  skills() {
    console.log(
      skillsIn(mindToRead(owner))
        .map(one => `${one.name}: ${one.about}`)
        .join('\n') || 'No skills yet.',
    )
  },
  skill() {
    const one =
      skillIn(mindToRead(owner), positionals[1]) ??
      fail(`There is no skill called ${positionals[1]}. See them with: skills`)
    console.log(`${one.name}: ${one.about}\n\n${one.body}`)
  },
  'skill-save'() {
    if (!from || isUser || !given || !positionals[1]) fail(USAGE)
    if (!existsSync(resolve(given))) fail(`There is no file ${resolve(given)}.`)
    const { isNew, others } = saveSkill(mindOf(from), board, positionals[1], {
      about,
      body: readFileSync(resolve(given), 'utf8'),
    })
    noted('skill')
    console.log(
      `${isNew ? 'Created' : 'Updated'} the skill ${positionals[1]}. You have ${others.length + 1} of ${MAX_SKILLS}.${isNew && others.length ? ` If it covers the same job as one of these, keep only one: ${others.map(one => one.name).join(', ')}.` : ''}`,
    )
  },
  'skill-drop'() {
    if (!from || isUser) fail(USAGE)
    dropSkill(mindOf(from), positionals[1])
    noted('skill')
    console.log(`Removed the skill ${positionals[1]}.`)
  },
  mind() {
    if (!isUser) fail('Only the user changes the memory of someone else.')
    const {
      act,
      name,
      session: id = board,
      line,
      skill,
      about: says,
      text: said,
    } = JSON.parse(readFileSync(0, 'utf8'))
    const folder = mindOf(calledHere(name) ?? fail(`There is no member called ${name}.`))

    const acts = {
      edit: () => editLine(folder, id, line, said) && 'Saved the line.',
      drop: () => dropLine(folder, id, line) && 'Deleted the line.',
      skill: () =>
        (skillIn(folder, skill) ?? fail(`There is no skill called ${skill}.`)) &&
        saveSkill(folder, skillIn(folder, skill).session || board, skill, {
          about: says,
          body: said,
        }) &&
        `Saved the skill ${skill}.`,
      'skill-drop': () => dropSkill(folder, skill) || `Deleted the skill ${skill}.`,
    }

    if (!Object.hasOwn(acts, act)) fail('Nothing was changed.')
    const did = acts[act]()
    noted('user')
    console.log(did)
  },
}

const run = Object.hasOwn(commands, positionals[0] ?? '') ? commands[positionals[0]] : fail(USAGE)

try {
  await run()
} catch (error) {
  if (!(error instanceof Refused)) throw error
  fail(error.message)
}
