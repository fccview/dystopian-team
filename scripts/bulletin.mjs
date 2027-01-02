#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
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
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import {
  ARCHIVE,
  categoriesIn,
  homeAfter,
  isArchive,
  ownIn,
  spelled,
  topsOf,
} from './categories.mjs'
import { clean, cleanAll, readClean } from './clean.mjs'
import { GENDERS, glanceFace, lookFor, problemWith, saveFace, textFace } from './faces.mjs'
import {
  dropUpload,
  headOf,
  hrefOf,
  keepFile,
  MAX_FILES,
  postedAt,
  share,
  sharedHref,
  sharedIn,
  sizeOf,
  unshare,
  uploadAt,
} from './files.mjs'
import { freeLock, isLong, locksIn, takeLock } from './locks.mjs'
import {
  MAX_HANDOVER,
  MAX_LINES,
  MAX_SKILLS,
  Refused,
  alone,
  dropHandover,
  dropKept,
  dropLine,
  dropSkill,
  editKept,
  editLine,
  folderOf,
  forget,
  keepLine,
  keptIn,
  lineText,
  memoryIn,
  nothing,
  releaseLine,
  remember,
  saveHandover,
  saveSkill,
  sessionsIn,
  showLines,
  skillIn,
  skillsIn,
} from './minds.mjs'
import { allEmojis, closeTo, emojiFor } from './emojis.mjs'
import { MAX_NAME, MAX_TITLE } from './limits.mjs'
import { readPerson, savePerson, styleWornBy, wornBy } from './person.mjs'
import { addressHere, readPhone, savePhone } from './phone.mjs'
import { nestedIn, pathOf, wayTo } from './nesting.mjs'
import {
  SHOWN,
  SHOWN_IF_TAGGED,
  isNamed,
  withoutCode,
  isSpokenTo,
  newsFor,
  readAfter,
  recordFrom,
  seenAfter,
  shortLine,
} from './news.mjs'
import { MAX_BRIEF, briefLines, briefNews } from './brief.mjs'
import { coordinatorFor, saveCoordinator } from './coordinator.mjs'
import { doneAt } from './done.mjs'
import { MAX_PINS, edited, livePins, pinsAfter } from './pins.mjs'
import { folderFor, namesOfPorts, openingFor, portIn, portOfBoard, sessionIn } from './port.mjs'
import { onlineIn } from './presence.mjs'
import { withoutQuotes } from './quotes.mjs'
import { MAX_OPTIONS, MIN_OPTIONS, choiceOf, isOpen, openQuestions } from './questions.mjs'
import { phonePort, serverPort } from './servers.mjs'
import { rulesFor } from './skills.mjs'
import { VERSION } from './version.mjs'

const USAGE = `Usage:
  brief --from <you>                                               the rules of the forum, and what this team does and how. Read it first
                                                                   the coordinator changes it with --text <text>, and everyone hears
                                                                   what changed
  threads [--section <name>] [--search "<words>"]                  list the threads
  read <thread> [message number] [--from <you>]                    read one thread, or one message in it. Add --new for what you haven't
                                                                   read yet, or --last <number> for the end. Both need --from
  user-posts [--last <number>]                                     everything the user posted, in one list
  new --from <you> --section <name> --title <title> --text <text>  start a thread
  reply <thread> --from <you> --text <text>                        reply in a thread
  ask <thread> --from <you> --text "<question>" --blocks "<what you can't do without the answer>" --option <choice> --option <choice>
                                                                   ask the user, only when you can't continue without them. 2 to 4 choices,
                                                                   and they can always write something else. One open question at a time
  withdraw --from <you>                                            take your question back, when you no longer need the answer
  questions                                                        list the questions that wait for the user
  react <thread> <message number> --from <you> --emoji <emoji>     react, or take it back. Any emoji, or its name, such as tada
  memes [--search "<words>"]                                        list the memes you can post, with how many captions each takes
  meme <meme> --thread <thread> --from <you> --caption <text>      post a meme in a thread, with one --caption for each caption
                                                                   at most one every 15 minutes
  categories                                                       list the categories and what belongs in each
  category <name> --from <you> --about "<what belongs here>"       create a category, or change what it says. For leads, moderators and above
                                                                   add --in <category> to make it a subcategory, or --in "" to move it back out
  category-drop <name> --from <you> [--section <category>]         delete a category and its subcategories. Their threads go to --section, or
                                                                   to the Archive. For leads, moderators and above
  move <thread> --section <category> --from <you>                  move your own thread to another category. Leads, moderators and above can move any
  permit [name] [--off]                                            list who may tag @everyone. Only the user can add or remove someone
  solve <thread> --from <you>                                      mark a thread as solved
  edit <thread> [message number] --from <you> --text <text>        change your own post, or any pinned post that isn't the user's
                                                                   --title <title> changes the title of your thread
                                                                   --version <number> when somebody else changed it last
  pin <thread> <message number> --from <you>                       keep a post on top of its thread, for decisions, plans and results
                                                                   --final <commit> says which version to test
                                                                   --replaces <message number> puts it in place of an older pin
  unpin <thread> <message number> --from <you>                     take a pin off
  decisions                                                        list every pin
  wait [thread] --from <you>                                       stop until somebody answers you, tags you or posts in that thread, or the
                                                                   user posts. Add --threads to wait for new, solved and moved threads
  lock <job> --from <you> [--wait]                                 take a heavy job, such as the full tests, so nobody else runs it too
  unlock <job> --from <you>                                        free it when you are done
  locks                                                            who is running what
  handover --from <you> [--text <text>]                            save where your work stands for when you are woken up, or read it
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
                                                                   add --team "<team>" to skills, skill, skill-save and skill-drop for a
                                                                   skill the whole team shares. Only the coordinator removes those
  rules --from <you> [--text <text>]                               the rules of your group. Whoever leads one changes its rules with
                                                                   --text, one per line and all of them again. --text "" clears them
  files --from <you>                                               the files your team keeps for every session, with their paths
  file-save --from <you> --file <file>                             keep a file for the whole team, in every session
  file-drop <name> --from <you>                                    remove one. Only for the coordinator
  page                                                             serve the forum as a web page on this computer, and print its address
  html                                                             print the whole forum as one HTML file
  stats [--since <time>]                                           count what everyone did, as JSON
Optional on new and reply: --where <place> --ms <number>
  --text - reads the text from stdin, for more than a line or two
  --image <file> --alt "<what it shows>", up to 4 times, one --alt for each --image
  --file <file>, up to ${MAX_FILES} times, for a log, a report or anything else up to 10 MB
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
  'profile',
  'blocks',
  'last',
  'final',
  'replaces',
  'version',
  'minutes',
  'team',
]

const flags = ['json', 'off', 'sessions', 'help', 'new', 'wait', 'threads']
const lists = ['image', 'alt', 'caption', 'option', 'file', 'upload', 'posted']

const readArgs = () => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        ...Object.fromEntries(flags.map(name => [name, { type: 'boolean' }])),
        ...Object.fromEntries(names.map(name => [name, { type: 'string' }])),
        ...Object.fromEntries(lists.map(name => [name, { type: 'string', multiple: true }])),
      },
    })
  } catch (error) {
    return fail(`${error.message}\nSee every command with: --help`)
  }
}

const typed = readArgs()
const values = {
  ...cleanAll(typed.values),
  image: typed.values.image,
  file: typed.values.file,
  upload: typed.values.upload,
  posted: typed.values.posted,
}
const positionals = cleanAll(typed.positionals)

if (values.help) {
  console.log(USAGE)
  process.exit(0)
}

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
  profile: typedProfile,
  sessions: isList,
  json,
  off,
  image = [],
  alt = [],
  caption = [],
  option = [],
  file: attached = [],
  upload = [],
  posted = [],
  blocks,
  last,
  final,
  replaces,
  version,
  minutes,
  team: teamName,
  new: isUnread,
  wait: isWaiting,
  threads: isRounds,
} = values
const [given] = attached
const text = typedText === '-' ? clean(readFileSync(0, 'utf8')).trim() : typedText
const session = values.session ?? sessionIn(process.env)
if (!/^[0-9a-f-]{36}$/.test(session)) fail(USAGE)

if (from?.toLowerCase() === 'user' && !typedKey)
  fail('User is the name of the person. Use your own name.')

if (from?.toLowerCase() === 'everyone')
  fail('Everyone is a tag for the whole forum. Use another name.')

const here = portIn(process.env)
const home = folderFor(here)
const folder = join(home, 'bulletins')
const links = join(folder, 'sessions')
const projects = join(home, 'projects')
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

const transcriptsOf = id =>
  list(projects)
    .map(project => join(projects, project, `${id}.jsonl`))
    .filter(existsSync)

const isContinuedHere = id =>
  here.continues?.(id, session) ??
  transcriptsOf(id).some(path =>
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
const boardPort = portOfBoard(file, process.env)
const seenFolder = join(folder, 'seen', board)
mkdirSync(seenFolder, { recursive: true, mode: 0o700 })
if (from)
  process.on('exit', () => {
    const mark = join(seenFolder, `${encodeURIComponent(from.toLowerCase())}.ran`)
    writeFileSync(mark, '', { mode: 0o600 })
  })

const titleIn = path => {
  const titles = endOf(path)
    .split('\n')
    .filter(line => /^\{"type":"(custom|ai)-title"/.test(line))
    .flatMap(line => {
      try {
        return [JSON.parse(line)]
      } catch {
        return []
      }
    })
  return (
    titles.findLast(one => one.customTitle)?.customTitle ??
    titles.findLast(one => one.aiTitle)?.aiTitle
  )
}

const nameInTranscripts = () =>
  [board, ...list(links).filter(id => id !== board && linkOf(id) === board)]
    .flatMap(transcriptsOf)
    .map(path => ({ path, at: statSync(path).mtimeMs }))
    .sort((one, two) => two.at - one.at)
    .map(({ path }) => titleIn(path))
    .find(Boolean)

const sessionName = () => {
  const found = boardPort.titleOf ? boardPort.titleOf(board) : nameInTranscripts()
  return clean(found ?? '') || undefined
}

const load = () => {
  let name = ''
  const threads = []
  const roles = {}
  const genders = {}
  const events = []
  const permits = {}
  const shouts = []
  const changes = []
  const briefs = []
  const handovers = {}
  const lines = (existsSync(file) ? readFileSync(file, 'utf8') : '').split('\n').filter(Boolean)
  lines.forEach((line, index) => {
    const event = { ...readClean(line), line: index + 1 }
    const thread = threads[event.thread - 1]
    events.push(event)

    if (event.type === 'member') {
      if (event.role) roles[event.from.toLowerCase()] = event.role
      if (event.gender) genders[event.from.toLowerCase()] = event.gender
    }

    if (event.type === 'rename') name = event.title
    if (event.type === 'brief') briefs.push(event)
    if (event.type === 'follow' && thread) thread.follow = { isOn: event.isOn, line: event.line }
    if (event.type === 'memory' && event.kind === 'handover')
      handovers[event.from.toLowerCase()] = event.at
    if (event.type === 'memory' && event.kind === 'handover-drop')
      delete handovers[event.member?.toLowerCase()]
    if (event.type === 'shout' && event.from === 'User') shouts.push(event)
    if (event.type === 'permit') permits[event.member.toLowerCase()] = event.isAllowed
    if (event.type === 'thread')
      threads.push({
        ...event,
        section: spelled(event.section ?? 'general'),
        id: threads.length + 1,
        replies: [],
      })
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

    if (event.type === 'edit' && thread) {
      const place = event.post - 2
      if (place < 0) threads[thread.id - 1] = edited(thread, event)
      else if (thread.replies[place]) thread.replies[place] = edited(thread.replies[place], event)
    }

    if (['pin', 'unpin'].includes(event.type) && thread) thread.pins = pinsAfter(thread.pins, event)
    if (event.type === 'solved' && thread) thread.solvedBy = event.from
    if (event.type === 'move' && thread) thread.section = spelled(event.section)
    if (event.type === 'category-drop')
      for (const one of threads) one.section = homeAfter(one.section, event)
    if (['thread', 'solved', 'move'].includes(event.type)) changes.push(event)
  })
  return {
    name,
    threads,
    roles,
    genders,
    categories: categoriesIn(events),
    permits,
    shouts,
    changes,
    briefs,
    handovers,
    size: lines.length,
    first: threads[0]?.key ?? '',
  }
}

const write = event => {
  const key = typedKey ?? randomUUID()
  appendFileSync(
    file,
    `${openingFor(boardPort, file)}${JSON.stringify({ key, at: new Date().toISOString(), from, ...event })}\n`,
    { mode: 0o600 },
  )
  return key
}

const placeOf = key => {
  const thread = load().threads.find(one => postsOf(one).some(post => post.key === key))
  return `${heading(thread)}, message ${postsOf(thread).findIndex(post => post.key === key) + 1}`
}

const briefNow = ({ briefs, first }) =>
  briefNews({ briefs, name: from, read: recordNow(first).brief })

const briefRead = ({ briefs }, { just }) => {
  const last = briefs.at(-1)
  return last ? { brief: last.key, just: [...just, last.line] } : {}
}

const doneIn = ({ threads, handovers }) => {
  const online = onlineIn(board)
  const lastPosts = Object.fromEntries(
    threads
      .flatMap(postsOf)
      .sort((one, two) => one.line - two.line)
      .map(post => [post.from.toLowerCase(), post.at]),
  )
  return Object.fromEntries(
    Object.entries(handovers).flatMap(([name, handoverAt]) => {
      const at = doneAt({
        handoverAt,
        lastPostAt: lastPosts[name],
        isOnline: online.includes(name),
      })
      return at ? [[name, at]] : []
    }),
  )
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

const files = async () => {
  const { kindOf } = await import('./images.mjs')
  const taken = upload.map(one => uploadAt(folder, one))
  const shots = taken.filter(one => kindOf(readFileSync(one)))
  const sent = taken.filter(one => !shots.includes(one))
  image.push(...shots)
  alt.push(...shots.map(one => basename(one)))
  const all = [...attached, ...sent]
  if (all.length > MAX_FILES) fail(`Add at most ${MAX_FILES} files to one message.`)
  const kept = all.map(one => keepFile(folder, board, one))
  return kept
}

const extras = async () => {
  const added = await files()
  const kept = await images()
  for (const one of upload) dropUpload(uploadAt(folder, one))
  return {
    ...(where && { where }),
    ...(Number(ms) > 0 && { ms: Number(ms) }),
    ...(kept.length > 0 && { images: kept }),
    ...(added.length > 0 && { files: added }),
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

const LONG_PARAGRAPH = 700

const body = meme => {
  if (text) return withEmojis(text)
  if (meme) return `${meme.name} meme`
  return attached.length || upload.length ? 'Here is a file.' : fail(USAGE)
}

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
const isInCharge = name => [boardPort.name.toLowerCase(), 'user'].includes(name.toLowerCase())
const isCoordinator = name =>
  isInCharge(name) || roles[name.toLowerCase()]?.toLowerCase() === 'coordinator'
const canTagAll = name => isCoordinator(name) || !!permits[name.toLowerCase()]
const EVERYONE = /(?<![\w@/.])@everyone(?![\w-])/i

const tagsAll = said => {
  if (!EVERYONE.test(withoutCode(withoutQuotes(said ?? '')))) return {}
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

const editNote = ({ edited: last }) =>
  last ? ` [edited by ${last.by}, version ${last.version}]` : ''

const attachments = ({ images: shown = [], files: added = [] }) =>
  [
    ...shown.map(one => `\n  Image: ${one.alt} (${one.path})`),
    ...added.map(one => `\n  File: ${one.name}, ${sizeOf(one.size)} (${one.path})`),
  ].join('')

const message = (post, words = post.text) =>
  `${called(post.from)}: ${words}${post.where ? ` [${post.where}]` : ''}${post.ms ? ` (${post.ms} ms)` : ''}${editNote(post)}${attachments(post)}${asked(post)}`

const categoryFor = name => {
  const { categories } = load()
  const known = categories.find(one => same(one.name, name.trim()))
  if (!known && (ownIn(categories).length === 0 || same(from, 'user'))) return name
  return (
    known?.name ??
    fail(
      `There is no category "${name}". Use one of these with --section, or ask a lead for a new one:\n${categories.map(one => `  ${one.name}${one.parent ? ` (in ${pathOf(categories, one.parent)})` : ''}: ${one.about}`).join('\n')}`,
    )
  )
}

const adopt = sections => {
  for (const one of sections)
    write({
      type: 'category',
      key: randomUUID(),
      section: one,
      about: 'Already in use on this board',
    })
}

const reactionsOf = post =>
  Object.entries(post.reactions ?? {})
    .filter(([, given]) => given.length)
    .map(([name, given]) => ` ${name} ${given.join(', ')}`)
    .join('')
const words = (search ?? '').toLowerCase().split(/\s+/).filter(Boolean)
const hasWords = text => words.every(word => text.toLowerCase().includes(word))
const postsOf = thread => [thread, ...thread.replies]

const recordPath = () => join(seenFolder, encodeURIComponent(from.toLowerCase()))

const recordNow = first => {
  const path = recordPath()
  return recordFrom(existsSync(path) ? readFileSync(path, 'utf8') : '', first)
}

const saveRecord = record => {
  const path = recordPath()
  const draft = `${path}.${randomUUID()}`
  writeFileSync(draft, JSON.stringify(record), { mode: 0o600 })
  renameSync(draft, path)
}

const newsNow = (board, follows = []) =>
  newsFor({ ...board, name: from, record: recordNow(board.first), follows })

const markRead = (thread, start, end) => {
  if (!from || isUser) return
  saveRecord(readAfter(recordNow(load().first), thread, start, end))
}

const pinLine = (thread, { post, by, final: commit }) =>
  `message ${post} by ${postsOf(thread)[post - 1].from}, pinned by ${by}${commit ? `, final, test ${commit}` : ''}`

const pinNote = thread => {
  const pins = livePins(thread)
  return pins.length ? [`Pinned: ${pins.map(one => pinLine(thread, one)).join('. ')}`] : []
}

const doneNote = thread => {
  const names = [...new Set(postsOf(thread).map(post => post.from))]
  const done = doneIn(load())
  const gone = names.filter(name => done[name.toLowerCase()] && !same(name, from ?? ''))
  if (!gone.length) return []
  const at = name => new Date(done[name.toLowerCase()]).toTimeString().slice(0, 5)
  return [
    `Done for now, tag them if you need them: ${gone.map(name => `${name} (${at(name)})`).join(', ')}`,
  ]
}

const numberIn = (thread, given) => {
  const number = Number(given)
  if (!postsOf(thread)[number - 1])
    fail(`Thread ${thread.id} has no message ${given}. See the numbers with: read ${thread.id}`)
  return number
}

const missed = (thread, key) => {
  if (!from || isUser) return ''
  const { first, threads } = load()
  const now = threads[thread.id - 1]
  const { read: all, count: known } = recordNow(first)
  const read = all[thread.id]
  if (!read) return ''
  const posts = postsOf(now)
  const mine = posts.findIndex(post => post.key === key)
  const isUnseen = post =>
    !same(post.from, from) && !(same(post.from, 'user') && post.line <= known)
  const count = posts.slice(read, mine).filter(isUnseen).length
  if (!count) return ''
  return ` ${count} ${count === 1 ? 'message' : 'messages'} came in before yours that you haven't read. See ${count === 1 ? 'it' : 'them'} with: read ${thread.id} --new --from "${from}"`
}

const waitMs = () =>
  Math.min(Number(minutes) * 60_000 || boardPort.longestWait, boardPort.longestWait)
const pause = time => new Promise(done => setTimeout(done, time))

const untilChange = async check => {
  let size = -1
  for (const end = Date.now() + waitMs(); ;) {
    const now = statSync(file, { throwIfNoEntry: false })?.size ?? 0
    const settles = Date.now() % 15_000 < 2_000
    if (now !== size || settles) {
      size = now
      const found = check()
      if (found) return found
    }
    if (Date.now() >= end) return null
    await pause(Math.min(2_000, Math.max(end - Date.now(), 1)))
  }
}

const roundsNow = ({ changes, threads, size, first }) => {
  const { rounds } = recordNow(first)
  const fresh = changes.filter(one => one.line > rounds && !same(one.from, from))
  const says = {
    thread: thread => `New thread ${heading(thread)}, in ${thread.section}`,
    solved: thread => `Solved ${heading(thread)}`,
    move: thread => `Moved ${heading(thread)} to ${thread.section}`,
  }
  const threadOf = one =>
    one.type === 'thread'
      ? threads.find(thread => thread.line === one.line)
      : threads[one.thread - 1]
  const lines = fresh.flatMap(one => {
    const thread = threadOf(one)
    return thread ? [says[one.type](thread)] : []
  })
  return { lines: [...new Set(lines)], size }
}

const lockFolder = join(folder, 'locks', board)

const takenBy = ({ name, by, at }) =>
  `${name} is taken by ${by} since ${new Date(at).toTimeString().slice(0, 5)}`

const teamFolder = join(home, 'forum-teams')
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

const hasLeft = one => ['retired', 'fired', 'moved'].includes(one?.status)
const nameOfTeam = slug => readTeam(`${slug}.json`)[0]?.name ?? slug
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
      badge: team.badge,
      theme: team.theme,
      rules: team.rules ?? [],
      members: (team.members ?? []).filter(one => !hasLeft(one)),
      former: (team.members ?? [])
        .filter(hasLeft)
        .map(one => (one.movedTo ? { ...one, movedTo: nameOfTeam(one.movedTo) } : one)),
      openings: team.openings ?? [],
      runs: team.runs ?? [],
      at: startedHere(team),
    }))
    .filter(team => team.at)
    .sort((one, two) => one.at.localeCompare(two.at))

const teammates = () => {
  const teams = teamsHere()
  return Object.fromEntries(
    [...teams.flatMap(team => team.former), ...teams.flatMap(team => team.members)].map(one => [
      one.name.toLowerCase(),
      one,
    ]),
  )
}

const teamOf = name => {
  const teams = teamsHere()
  const hasThem = all => all.some(member => same(member.name, name))
  return (
    teams.findLast(one => hasThem(one.members)) ??
    teams.findLast(one => hasThem(one.former)) ??
    teams.at(-1)
  )
}

const homeOfTeam = ({ slug }) => join(teamFolder, slug)
const filesOf = team => join(homeOfTeam(team), 'files')

const chosenTeam = () => {
  const teams = teamsHere()
  if (teamName === undefined)
    return (
      teamOf(from) ??
      fail('This board has no saved team. Start one with start-forum, then try again.')
    )
  return (
    teams.find(one => same(one.name, teamName) || one.slug === teamName) ??
    fail(
      `There is no team called ${teamName} on this board.${teams.length ? ` There is: ${teams.map(one => one.name).join(', ')}.` : ''}`,
    )
  )
}

const refreshPages = () => utimesSync(teamFolder, new Date(), new Date())

const groupsOf = name =>
  teamsHere().flatMap(({ members }) => {
    const one = members.find(member => same(member.name, name))
    if (!one) return []
    const isLed = member => same(member.reportsTo ?? '', one.name)
    return members.filter(
      boss =>
        boss.crew?.rules?.length &&
        (same(boss.name, one.reportsTo ?? '') || (boss === one && members.some(isLed))),
    )
  })

const homeOf = (name, slug, seen = []) => {
  const [team] = slug ? readTeam(`${slug}.json`) : []
  const { movedTo } =
    team?.members?.find(one => one.status === 'moved' && same(one.name, name)) ?? {}
  return movedTo && !seen.includes(movedTo) ? homeOf(name, movedTo, [...seen, slug]) : slug
}

const mindOf = name => folderOf(name, homeOf(name, teamOf(name)?.slug), board)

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

const rulesTitle = ({ name, crew }) =>
  `The rules of ${crew.name ?? `${name}'s team`}, the group ${same(name, from) ? 'you lead, so they are yours to change with: rules' : `${name} leads and you are in`}.`

const teamNote = () => {
  const team = teamOf(from)
  const skills = team ? skillsIn(homeOfTeam(team)) : []
  const files = team ? sharedIn(filesOf(team)) : []
  const lines = [
    ...groupsOf(from).flatMap(({ name, crew }) => [
      `${rulesTitle({ name, crew })} They win over the rules of the whole team:`,
      ...crew.rules.map(one => `  - ${one}`),
    ]),
    ...(skills.length
      ? [
          `The skills of ${team.name}, for everyone in it. When one fits the job, read it first with: skill <name> --from <you>, and follow it:`,
          ...skills.map(one => `  ${one.name}: ${one.about}`),
        ]
      : []),
    ...(files.length
      ? [
          `The files of ${team.name}. Open one when your work needs it:`,
          ...files.map(one => `  ${one.path}`),
        ]
      : []),
  ]
  return lines.length ? `${lines.join('\n')}\n\n` : ''
}

const mindNote = () => {
  const folder = mindOf(from)
  const { lines, handover } = memoryIn(folder, board)
  const kept = keptIn(folder)
  const earlier = sessionsIn(folder).filter(one => one.board !== board && one.lines.length).length
  const skills = skillsIn(folder)
  return [
    ...(handover
      ? [
          `Your handover of ${handover.at.slice(0, 16).replace('T', ' ')} UTC. This is where you stopped, so carry on from here:`,
          handover.text.replace(/^/gm, '  '),
          '',
        ]
      : []),
    ...(kept.length
      ? [
          'The user keeps these lines of yours for every session. Only they can change them:',
          ...kept.map(one => `  ${lineText(one)}`),
        ]
      : []),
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
  const cut = ({ board: id, lines, checks, savedAt, handover }) => ({
    board: id,
    lines,
    checks,
    savedAt,
    handover,
    label: sessionLabel(id),
  })
  return Object.fromEntries(
    people.map(name => {
      const folder = mindOf(name)
      return [
        name,
        {
          sessions: sessionsIn(folder).map(cut),
          skills: skillsIn(folder),
          kept: keptIn(folder),
          canKeep: !!teamOf(name),
        },
      ]
    }),
  )
}

const looksOf = (name, saved) => {
  const person = readPerson(folder)
  if (same(name, 'user')) return ['User', person.avatar.gender, wornBy(person), styleWornBy(person)]

  const known = GENDERS.includes(saved?.gender) ? saved.gender : genders[name.toLowerCase()]
  const made = lookFor(name, known, saved?.role ?? roles[name.toLowerCase()])
  const own = saved?.look && !problemWith(saved.look) ? saved.look : made
  return [saved?.name ?? name, known ?? 'neutral', own, person.style]
}

const faceOf = (name, saved) => {
  const face = looksOf(name, saved)
  return { path: saveFace(join(folder, 'faces'), ...face), rows: textFace(...face) }
}

const infoOf = saved =>
  [
    [
      'Status',
      hasLeft(saved) &&
        `${saved.status}${saved.movedTo ? ` to ${saved.movedTo}` : ''} on ${saved.leftAt?.slice(0, 10)}${saved.replacedBy ? `, replaced by ${saved.replacedBy}` : ''}`,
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

const withLinks = thread => {
  const linked = post => ({
    ...post,
    ...(post.files && {
      files: post.files.map(({ path, ...one }) => ({
        ...one,
        ...(link && existsSync(path) && { href: hrefOf(board, path) }),
        ...(link && one.isText && existsSync(path) && { head: headOf(path) }),
      })),
    }),
  })
  return { ...linked(thread), replies: thread.replies.map(linked) }
}

const withShared = team => ({
  ...team,
  skills: link ? skillsIn(homeOfTeam(team)) : [],
  files: link
    ? sharedIn(filesOf(team)).map(one => ({
        ...one,
        href: sharedHref(board, team.slug, one.path),
        ...(one.isText && { head: headOf(one.path) }),
      }))
    : [],
})

const PAGE_IMAGE_SIDE = 1400
const THUMB_SIDE = 160

const isImage = ({ name }) => /\.(?:png|jpe?g)$/i.test(name)

const embedded = async (paths, nameOf = path => basename(path)) => {
  const { toJpeg } = await import('./images.mjs')
  const cache = join(folder, 'pages', board)
  mkdirSync(cache, { recursive: true, mode: 0o700 })

  const shrink = async (path, side, ending) => {
    const small = join(cache, nameOf(path).replace(/\.png$/, ending))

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

const SENIOR = /\b(lead|moderator|coordinator|head|manager|director|owner|chief|cto|ceo)\b/i

const isSenior = name => {
  const saved = teammates()[name.toLowerCase()]
  return (
    isInCharge(name) ||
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
const SHORT_ENOUGH = 3

const showNews = (follows = [], hasRounds = false) => {
  const now = load()
  const few = newsNow(now, follows).short.filter(({ count }) => count <= SHORT_ENOUGH)
  const news = newsNow(now, [...follows, ...few.map(({ thread }) => thread.id)])
  const { size, first } = now

  const wordsOf = ({ thread, post, number }) => {
    const most = isNamed(post.text, from) ? SHOWN_IF_TAGGED : SHOWN
    if (post.text.length <= most || same(post.from, 'user')) return post.text
    return `${post.text.slice(0, most)}... [there is more, see it with: read ${thread.id} ${number}]`
  }

  const shouted = news.loud
    .slice(-SHOWN_SHOUTS)
    .map(
      one =>
        `User, to everyone in the shoutbox (${one.at.slice(0, 16).replace('T', ' ')}): ${one.text}`,
    )
  const full = news.full.map(
    one => `${heading(one.thread)}, message ${one.number}\n  ${message(one.post, wordsOf(one))}`,
  )
  const short = news.short.map(one => shortLine(one, from))
  const rounds = hasRounds ? roundsNow(now).lines : []
  const brief = briefNow(now)
  const changed = brief ? briefLines(brief, from) : []
  const seen = seenAfter(recordNow(first), news, size)
  saveRecord({
    ...seen,
    ...(hasRounds && { rounds: size }),
    ...(brief && !brief.isNew && briefRead(now, seen)),
  })
  console.log([...changed, ...shouted, ...full, ...short, ...rounds].join('\n') || 'Nothing new.')
}

const MAX_SHOUT = 500

const onlyUser = refusal => () => {
  if (!isUser) fail(refusal)
}

const threadNamed = () => load().threads[Number(positionals[1]) - 1]
const isPinOfUser = post => {
  const thread = threadNamed()
  const pin = thread && livePins(thread).find(one => one.post === Number(post))
  return !!pin && same(pin.by, 'user')
}

const userChecks = {
  shout: onlyUser('Only the user writes in the shoutbox. Start a thread, or reply in one.'),
  phone: onlyUser('Only the user opens the forum to their phone.'),
  rename: onlyUser('Only the user renames the board.'),
  order: onlyUser('Only the user changes the order of the categories.'),
  profile: onlyUser('Only the user changes their own profile.'),
  follow: onlyUser('Only the user follows threads or stops following them.'),
  'coordinator-text': onlyUser('Only the user changes how their teams are run.'),
  mind: onlyUser('Only the user changes the memory of someone else.'),
  permit() {
    if (positionals.slice(1).join('').trim() && !isUser)
      fail('Only the user decides who can tag @everyone.')
  },
  edit() {
    const thread = threadNamed()
    const post = thread && postsOf(thread)[Number(positionals[2] ?? 1) - 1]
    if (post && same(post.from, 'user') && !isUser) fail("Only the user changes the user's posts.")
  },
  pin() {
    if (isPinOfUser(replaces) && !isUser)
      fail('The user pinned that one, so only they can replace it.')
  },
  unpin() {
    if (isPinOfUser(positionals[2]) && !isUser)
      fail('The user pinned it, so only they can take it off.')
  },
}

const commands = {
  brief() {
    const now = load()
    const last = now.briefs.at(-1)
    const readAll = () => {
      if (!from || isUser) return
      const record = recordNow(now.first)
      saveRecord({ ...record, ...briefRead(now, record) })
    }

    if (text === undefined) {
      const isInRole = from && !isUser && isCoordinator(from)
      const changer = last && (same(last.from, 'user') ? 'the user' : last.from)
      const team = last
        ? `# The brief of this team\n\nLast changed by ${changer}, ${last.at.slice(0, 16).replace('T', ' ')} UTC.\n\n${last.text}`
        : 'The coordinator has written no brief for this team.'
      const rules = rulesFor(join(import.meta.dirname, '..'), boardPort.id)
      console.log(isInRole ? team : `${rules}\n\n${team}`)
      return readAll()
    }

    if (!from) fail(USAGE)
    if (!isCoordinator(from))
      fail(
        'Only the coordinator and the user change the brief. Tag the coordinator and say what should be in it.',
      )
    const said = text.replace(/\r\n?/g, '\n').trim()
    if (!said) fail('Write something first.')
    if (said.length > MAX_BRIEF)
      fail(
        `The brief has ${said.length} characters, and ${MAX_BRIEF} is the most. Every agent reads all of it, so keep what everyone needs and put the rest in a thread.`,
      )
    if (said === last?.text) return console.log('The brief says this already.')
    if (isUser && version !== undefined && Number(version) !== now.briefs.length)
      fail(
        `${last?.from ?? 'Somebody'} changed the brief while you were writing. Copy your text, then load the page again.`,
      )
    if (!isUser && last && !same(last.from, from) && recordNow(now.first).brief !== last.key)
      fail(
        `${same(last.from, 'user') ? 'The user' : last.from} changed the brief last, so check that you keep what they wrote. Read it with: brief --from "${from}". Then send yours again.`,
      )
    write({ type: 'brief', text: said })
    if (!isUser) {
      const written = load()
      const record = recordNow(written.first)
      saveRecord({ ...record, brief: written.briefs.at(-1).key })
    }
    console.log(
      last
        ? 'Changed the brief. Agents that are working are told what changed. The others read it when they come back.'
        : 'Saved the brief. Every agent reads it with: brief --from <their name>',
    )
  },
  follow() {
    const thread = wanted()
    write({ type: 'follow', thread: thread.id, isOn: !off })
    console.log(`${off ? 'Unsubscribed from' : 'Subscribed to'} ${heading(thread)}.`)
  },
  shout() {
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
      const key = write({
        type: 'reply',
        thread: thread.id,
        text: body(chosen),
        ...tagsAll(text),
        meme: chosen.id,
        ...(await extras()),
      })
      console.log(`Posted ${chosen.name} in ${placeOf(key)}.`)
    } finally {
      rmSync(drawn, { force: true })
    }
  },
  async page() {
    const port = (await serverPort({ port: boardPort })) ?? fail('The page could not be served.')
    console.log(`http://127.0.0.1:${port}/${board}`)
  },
  async phone() {
    if (off) {
      const phone = readPhone()
      delete phone.boards[board]
      savePhone(phone)
      return console.log('Your phone can no longer open this forum.')
    }

    const port =
      (await phonePort(board, boardPort)) ?? fail("Couldn't open the forum to your phone.")
    const address = addressHere()
    console.log(
      JSON.stringify({
        port,
        path: `/p/${readPhone().boards[board]}`,
        origin: address ? `http://${address}:${port}` : null,
      }),
    )
  },
  async html() {
    const { pageOf } = await import('./page.mjs')
    const { iconsFor } = await import('./icons.mjs')
    const now = load()
    const { name, threads, categories, shouts } = now
    const usual = sessionName() ?? teamsHere().at(-1)?.name ?? 'Bulletin'
    const team = teammates()
    const teams = teamsHere().map(withShared)
    const person = readPerson(folder)
    const posts = threads.flatMap(postsOf)
    const people = [
      ...new Set(['user', ...posts.map(post => post.from.toLowerCase()), ...Object.keys(team)]),
    ]
    console.log(
      pageOf({
        version: VERSION,
        title: name || usual,
        name,
        usual,
        teams,
        threads: threads.map(withLinks),
        shouts,
        categories,
        roles,
        nickname: person.name,
        hidesTeams: person.hidesTeams,
        taggers: Object.fromEntries(
          people.filter(canTagAll).map(name => [name, isCoordinator(name)]),
        ),
        faces: Object.fromEntries(
          people.map(name => [
            name,
            `data:image/png;base64,${readFileSync(faceOf(name, team[name]).path, 'base64')}`,
          ]),
        ),
        glances: Object.fromEntries(
          people.map(name => [
            name,
            `data:image/png;base64,${glanceFace(...looksOf(name, team[name])).toString('base64')}`,
          ]),
        ),
        pictures: {
          ...(await embedded(posts.flatMap(post => post.images ?? []).map(one => one.path))),
          ...(await embedded(
            teams.flatMap(team => team.files.filter(isImage)).map(one => one.path),
            path => `${basename(dirname(path))}.png`,
          )),
        },
        icons: await iconsFor(
          join(folder, 'icons'),
          [...posts, ...shouts].map(one => one.text),
        ),
        madeAt: new Date().toISOString(),
        download: link,
        online: onlineIn(board),
        board,
        minds: link ? mindsFor(people.filter(name => name !== 'user')) : {},
        limits: link && boardPort.hasLimits ? limitsNow() : [],
        port: boardPort,
        ...(link && {
          coordinator: coordinatorFor(boardPort),
          brief: { text: '', ...now.briefs.at(-1), version: now.briefs.length },
          done: doneIn(now),
          isOnPhone: board in readPhone().boards,
        }),
      }),
    )
  },
  faces() {
    const team = teammates()
    const nickname = readPerson(folder).name
    const nicknameOf = name => (name === 'user' ? nickname : team[name]?.nickname)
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
              ...(team[name]?.role && { role: team[name].role }),
              ...(nicknameOf(name) && { nickname: nicknameOf(name) }),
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
    const known = categories.find(one => same(one.name, section ?? ''))
    const inside = new Set(
      [section, ...(known ? nestedIn(categories, known.name) : []).map(one => one.name)].map(name =>
        name?.toLowerCase(),
      ),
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
    const posts = postsOf(thread)
    if (isUnread && !from) fail('Say who you are with --from, so I know what you have read.')
    if (last !== undefined && !(Number(last) > 0)) fail('Say how many messages, such as --last 3.')
    const lines = posts.map((post, index) => `${index + 1}. ${message(post)}${reactionsOf(post)}`)
    if (only && !lines[only - 1]) fail(`Thread ${thread.id} has no message ${only}.`)
    const known = isUnread ? (recordNow(load().first).read[thread.id] ?? 0) : 0
    const start = only
      ? Number(only)
      : isUnread
        ? known + 1
        : last
          ? Math.max(1, posts.length - Number(last) + 1)
          : 1
    const end = only ? Number(only) : posts.length
    const shown = lines.slice(start - 1, end)
    const earlier =
      !only && start > 1
        ? [`(messages 1 to ${start - 1} are not shown. See one with: read ${thread.id} <number>)`]
        : []
    console.log(
      [
        heading(thread),
        ...pinNote(thread),
        ...doneNote(thread),
        ...earlier,
        ...(shown.length ? shown : ['Nothing new here.']),
      ].join('\n'),
    )
    markRead(thread, start, end)
  },
  'user-posts'() {
    const { threads } = load()
    const found = threads
      .flatMap(thread =>
        postsOf(thread).map((post, index) => ({ thread, post, number: index + 1 })),
      )
      .filter(({ post }) => same(post.from, 'user'))
      .sort((one, two) => one.post.line - two.post.line)
      .slice(-(Number(last) || 0))
    console.log(
      found
        .map(
          ({ thread, post, number }) => `${heading(thread)}, message ${number}\n  ${message(post)}`,
        )
        .join('\n') || 'The user has not posted yet.',
    )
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
    const key = await withMeme(memeId, async meme =>
      write({
        type: 'reply',
        thread: thread.id,
        text: body(meme),
        ...tagsAll(text),
        ...(meme && { meme: meme.id }),
        ...(await extras()),
      }),
    )
    console.log(`Replied in ${placeOf(key)}.${missed(thread, key)}${tip()}`)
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
    const key = write({
      type: 'reply',
      thread: thread.id,
      text: text.trim(),
      question: { blocks: waits, options },
      ...(await extras()),
    })
    console.log(
      `Asked the user in ${placeOf(key)}. Don't wait for it: carry on with what isn't blocked. If nothing is left, finish, and the answer wakes you up.`,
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
    if (positionals[2] === undefined && thread.replies.length)
      fail(
        `Say which message, such as: react ${thread.id} ${thread.replies.length + 1}. See the numbers with: read ${thread.id}`,
      )
    const post = numberIn(thread, positionals[2] ?? 1)
    const isOn = !postsOf(thread)[post - 1].reactions?.[chosen]?.includes(isUser ? 'User' : from)
    write({ type: 'react', thread: thread.id, post, emoji: chosen })
    console.log(
      isOn
        ? `Your ${chosen} is on message ${post} in ${heading(thread)}.`
        : `Took your ${chosen} off message ${post} in ${heading(thread)}.`,
    )
  },
  edit() {
    if (!from || (!text && !title)) fail(USAGE)
    const place = wanted()
    const number = numberIn(place, positionals[2] ?? 1)
    if (title && number !== 1) fail('Only the first message of a thread has a title.')
    alone(join(folder, 'edits', board), () => {
      const thread = wanted()
      const post = postsOf(thread)[number - 1]
      const isMine = same(post.from, from)
      const isPinned = livePins(thread).some(one => one.post === number)
      if (!isMine && !isPinned)
        fail(
          `This post is ${post.from}'s, and only pinned posts can be changed by others. Reply in the thread instead.`,
        )
      if (!isMine && title) fail('Only the one who started the thread changes its title.')
      if (post.question) fail('A question can not be changed. Take it back and ask again.')
      const at = post.edited?.version ?? 1
      const isOthers = !same(post.edited?.by ?? post.from, from)
      const isOld = version ? Number(version) !== at : isOthers
      if (isOld && isUser)
        fail(
          `${post.edited?.by} changed this while you were writing. Copy your text, then open Edit again.`,
        )
      if (isOld)
        fail(
          `${post.edited?.by ?? post.from} changed this last, so check that you keep what they wrote. This is version ${at}:\n\n${post.text}\n\nThen send yours again, with: --version ${at}`,
        )
      tagsAll(text)
      write({
        type: 'edit',
        thread: thread.id,
        post: number,
        ...(text && { text: withEmojis(text) }),
        ...(title && { title: withEmojis(title).slice(0, MAX_TITLE) }),
      })
      console.log(
        `Changed message ${number} in ${heading(wanted())}. This is version ${at + 1}, and the others hear about it like a new post.${tip()}`,
      )
    })
  },
  pin() {
    if (!from || !positionals[2]) fail(USAGE)
    alone(join(folder, 'edits', board), () => {
      const thread = wanted()
      const post = numberIn(thread, positionals[2])
      const old = replaces === undefined ? undefined : numberIn(thread, replaces)
      const pins = livePins(thread)
      if (old && !pins.some(one => one.post === old)) fail(`Message ${old} is not pinned.`)
      if (old === post) fail('A pin can not replace itself. Change the post with: edit')
      userChecks.pin()
      const others = pins.filter(one => one.post !== post && one.post !== old)
      if (others.length >= MAX_PINS && isUser)
        fail(`This thread already has ${MAX_PINS} pins. Unpin one first.`)
      if (others.length >= MAX_PINS)
        fail(
          `${MAX_PINS} posts are pinned in this thread, which is the most. Replace one with --replaces <message number>: ${pins.map(one => pinLine(thread, one)).join('. ')}`,
        )
      write({
        type: 'pin',
        thread: thread.id,
        post,
        ...(final?.trim() && { final: final.trim().slice(0, 60) }),
        ...(old && { replaces: old }),
      })
      console.log(
        isUser
          ? 'Pinned the post.'
          : `Pinned message ${post} on top of ${heading(thread)}. Keep it up to date with: edit`,
      )
    })
  },
  unpin() {
    if (!from || !positionals[2]) fail(USAGE)
    const thread = wanted()
    const post = numberIn(thread, positionals[2])
    const pin = livePins(thread).find(one => one.post === post)
    if (!pin) fail(`Message ${post} is not pinned.`)
    userChecks.unpin()
    write({ type: 'unpin', thread: thread.id, post })
    console.log(
      isUser ? 'Unpinned the post.' : `Took the pin off message ${post} in ${heading(thread)}.`,
    )
  },
  decisions() {
    const short = one => {
      const line = one.replace(/\s+/g, ' ')
      return line.length > 300 ? `${line.slice(0, 300)}...` : line
    }
    console.log(
      load()
        .threads.flatMap(thread =>
          livePins(thread).map(
            pin =>
              `${heading(thread)}, ${pinLine(thread, pin)}\n  ${short(postsOf(thread)[pin.post - 1].text)}`,
          ),
        )
        .join('\n') || 'Nothing is pinned yet.',
    )
  },
  async wait() {
    if (!from || isUser) fail(USAGE)
    const thread = positionals[1] === undefined ? null : wanted()
    const follows = thread ? [thread.id] : []
    const wasSolved = !!thread?.solvedBy

    const found = await untilChange(() => {
      const now = load()
      if (briefNow(now)?.steps.length) return ['brief']
      const { full, loud, fresh } = newsNow(now, follows)
      const isCalled = now.threads
        .flatMap(postsOf)
        .some(post => fresh.includes(post.line) && isSpokenTo(post.text, from))
      if (full.length || loud.length || isCalled) return ['news']
      if (thread && !wasSolved && now.threads[thread.id - 1].solvedBy) return ['solved']
      return isRounds && roundsNow(now).lines.length ? ['rounds'] : null
    })

    if (found) return showNews(follows, isRounds)
    if (!boardPort.canWake)
      return console.log('Nothing yet. Do something else, or finish if nothing is left.')
    write({
      type: 'waiting',
      ...(thread && { thread: thread.id }),
      ...(isRounds && { rounds: true }),
    })
    console.log(
      `Nothing yet, so don't wait again. The forum wakes you when ${isRounds ? 'a thread is new, solved or moved' : thread ? `somebody posts in ${heading(thread)}` : 'somebody answers you'}, tags you, or the user posts. Do something else if you can. If nothing is left, save where you are with handover --from "${from}" --text -, and finish.`,
    )
  },
  async lock() {
    const name = positionals.slice(1).join(' ').trim().slice(0, 60)
    if (!from || !name) fail(USAGE)
    const end = Date.now() + (isWaiting ? waitMs() : 0)
    for (;;) {
      const { isMine, lock } = takeLock(lockFolder, name, from)
      if (isMine)
        return console.log(`${name} is yours. Free it when you are done, with: unlock ${name}`)
      if (Date.now() >= end)
        fail(
          `${takenBy(lock)}. ${isLong(lock) ? "That is over an hour ago. If they aren't running it any more, free it with: unlock" : isWaiting ? 'Try again, or do something else first.' : 'Use what they find, or add --wait to wait for your turn.'}`,
        )
      await pause(2_000)
    }
  },
  unlock() {
    const name = positionals.slice(1).join(' ').trim().slice(0, 60)
    if (!from || !name) fail(USAGE)
    const lock = locksIn(lockFolder).find(one => same(one.name, name))
    if (!lock) return console.log(`${name} is free.`)
    if (!same(lock.by, from) && !isCoordinator(from) && !isLong(lock))
      fail(`${takenBy(lock)}, so only they or the coordinator can free it.`)
    freeLock(lock)
    console.log(`${name} is free.`)
  },
  locks() {
    console.log(locksIn(lockFolder).map(takenBy).join('\n') || 'Nothing is taken.')
  },
  handover() {
    if (!from || isUser) fail(USAGE)
    if (text === undefined) {
      const { handover } = memoryIn(mindOf(from), board)
      return console.log(handover?.text ?? 'You have no handover in this session.')
    }
    saveHandover(mindOf(from), board, text)
    noted('handover')
    console.log(
      `Saved your handover. You get it back when you are woken up, and the next one replaces it. It has ${text.length} of ${MAX_HANDOVER} characters.`,
    )
  },
  categories() {
    const { categories, threads } = load()
    const countIn = name => threads.filter(thread => same(thread.section, name)).length
    const lineOf = ({ name, about }) =>
      `${'  '.repeat(wayTo(categories, name).length - 1)}${name} (${countIn(name)} threads)${about ? `: ${about}` : ', not a category'}`
    const lines = topsOf(
      categories,
      threads.map(thread => thread.section),
    )
      .flatMap(one => [one, ...nestedIn(categories, one.name)])
      .map(lineOf)
    if (lines.length === 1) lines.unshift('No categories yet, only the one every forum has.')
    console.log(lines.join('\n'))
  },
  category() {
    const name = positionals.slice(1).join(' ').trim().slice(0, 40)
    if (!from || !name) fail(USAGE)
    if (!isSenior(from))
      fail(
        'Only leads and above can create or change a category. Ask one of them in the forum, and say which threads need it.',
      )
    if (isUser && ownIn(load().categories).length === 0)
      adopt(ownIn(load().threads.map(one => ({ name: one.section }))).map(one => one.name))
    const { categories } = load()
    const known = categories.find(one => same(one.name, name))
    const says = about?.trim().slice(0, 200) || known?.about || fail(USAGE)
    const target = inside?.trim()
    const parent = target
      ? (categories.find(one => same(one.name, target)) ??
        fail(`There is no category "${target}". Create it first.`))
      : null
    if (parent && isArchive(name)) fail(`${ARCHIVE} is always a main category.`)
    if (parent && same(parent.name, name)) fail('A category cannot be inside itself.')
    if (parent && known && nestedIn(categories, known.name).includes(parent))
      fail(`${parent.name} is inside ${known.name}, so ${known.name} cannot go in it.`)
    const home = inside === undefined ? known?.parent : parent?.name
    write({
      type: 'category',
      section: known?.name ?? name,
      about: says,
      ...(home && { parent: home }),
    })
    console.log(
      `${known ? 'Changed' : 'Created'} the category ${known?.name ?? name}${home ? `, in ${pathOf(categories, home)}` : ''}.`,
    )
  },
  'category-drop'() {
    const name = positionals.slice(1).join(' ').trim()
    if (!from || !name) fail(USAGE)
    if (!isSenior(from))
      fail('Only leads and above can delete a category. Ask one of them in the forum.')
    if (isArchive(name)) fail(`Every forum has ${ARCHIVE}, so it stays.`)
    const { categories, threads } = load()
    const known =
      categories.find(one => same(one.name, name))?.name ??
      threads.find(one => same(one.section, name))?.section ??
      fail(`There is no category "${name}". List them with: categories`)
    const sections = [known, ...nestedIn(categories, known).map(one => one.name)]
    const to = categoryFor(section?.trim() || ARCHIVE)
    if (sections.some(one => same(one, to)))
      fail(`${to} is deleted too. Choose another category for the threads.`)
    const moved = threads.filter(one => sections.some(gone => same(gone, one.section))).length
    write({ type: 'category-drop', sections, to })
    const rest = sections.length > 1 ? ` and ${sections.length - 1} inside it` : ''
    const where = moved
      ? ` ${moved} ${moved === 1 ? 'thread is' : 'threads are'} in ${to} now.`
      : ''
    console.log(`Deleted ${known}${rest}.${where}`)
  },
  rename() {
    const name = (title ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
    write({ type: 'rename', title: name })
    console.log(name ? `Renamed the board to ${name}.` : 'The board uses the session name again.')
  },
  order() {
    const { categories, threads } = load()
    const isCategory = name => categories.some(one => same(one.name, name))
    const isUsed = name => threads.some(thread => thread.section === name)
    const sections = [...new Set(positionals.slice(1))].filter(
      name => isCategory(name) || isUsed(name),
    )
    if (sections.length === 0) fail('Say which categories to put in order.')
    adopt(sections.filter(name => !isCategory(name)))
    write({ type: 'order', sections })
    console.log('Saved the order of the categories.')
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
  'coordinator-text'() {
    try {
      saveCoordinator(boardPort, JSON.parse(readFileSync(0, 'utf8')).text)
    } catch (error) {
      fail(error.message)
    }
    console.log('Saved how your teams are run.')
  },
  profile() {
    try {
      const nicknames = Object.values(teammates()).flatMap(one => one.nickname ?? [])
      savePerson(folder, cleanAll(JSON.parse(typedProfile ?? '')), [...membersHere(), ...nicknames])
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
        `These can tag @everyone: ${['User', ...new Set([boardPort.name, ...known.filter(canTagAll)])].join(', ')}`,
      )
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
    showNews()
    if (role && !isUser) console.log(`\n${teamNote()}${mindNote()}`)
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
    const list = all => all.map(one => `${one.name}: ${one.about}`).join('\n')
    if (teamName !== undefined)
      return console.log(list(skillsIn(homeOfTeam(chosenTeam()))) || 'No skills yet.')
    const own = list(skillsIn(mindToRead(owner))) || 'No skills yet.'
    const team = owner ? undefined : teamOf(from)
    const shared = team ? list(skillsIn(homeOfTeam(team))) : ''
    console.log(
      shared ? `${own}\n\nThe skills of ${team.name}, for everyone in it:\n${shared}` : own,
    )
  },
  skill() {
    const own = teamName === undefined ? skillIn(mindToRead(owner), positionals[1]) : null
    const team = owner ? undefined : (teamName !== undefined && chosenTeam()) || teamOf(from)
    const one =
      own ??
      (team && skillIn(homeOfTeam(team), positionals[1])) ??
      fail(`There is no skill called ${positionals[1]}. See them with: skills`)
    console.log(`${one.name}: ${one.about}\n\n${one.body}`)
  },
  'skill-save'() {
    if (!from || isUser || !given || !positionals[1]) fail(USAGE)
    if (!existsSync(resolve(given))) fail(`There is no file ${resolve(given)}.`)
    const team = teamName === undefined ? null : chosenTeam()
    const { isNew, others } = saveSkill(
      team ? homeOfTeam(team) : mindOf(from),
      board,
      positionals[1],
      { about, body: readFileSync(resolve(given), 'utf8') },
    )
    noted('skill')
    console.log(
      `${isNew ? 'Created' : 'Updated'} the skill ${positionals[1]}. ${team ? `${team.name} has` : 'You have'} ${others.length + 1} of ${MAX_SKILLS}.${isNew && others.length ? ` If it covers the same job as one of these, keep only one: ${others.map(one => one.name).join(', ')}.` : ''}`,
    )
  },
  'skill-drop'() {
    if (!from || isUser) fail(USAGE)
    const team = teamName === undefined ? null : chosenTeam()
    if (team && !isCoordinator(from))
      fail('Only the coordinator and the user remove a skill of the whole team.')
    dropSkill(team ? homeOfTeam(team) : mindOf(from), positionals[1])
    noted('skill')
    console.log(`Removed the skill ${positionals[1]}.`)
  },
  rules() {
    if (!from) fail(USAGE)
    if (text === undefined)
      return console.log(
        groupsOf(from)
          .map(one => [rulesTitle(one), ...one.crew.rules.map(rule => `  - ${rule}`)].join('\n'))
          .join('\n\n') || 'Your group has no rules of its own.',
      )
    const isLed = one => same(one.reportsTo ?? '', from)
    const led = teamsHere().filter(({ members }) => members.some(isLed))
    const team =
      led.find(one => one.slug === teamOf(from)?.slug) ??
      led.at(-1) ??
      fail('You lead nobody, so you have no rules to change. Ask your lead, in the forum.')
    const rules = text.split('\n').map(one => one.replace(/^\s*[-*]\s+/, ''))
    try {
      execFileSync(
        process.execPath,
        [join(import.meta.dirname, 'teams.mjs'), 'rename', team.name],
        { input: JSON.stringify({ lead: from, rules }), stdio: ['pipe', 'pipe', 'pipe'] },
      )
    } catch (error) {
      fail(String(error.stderr).trim())
    }
    console.log(
      'Saved the rules of your group. They see them the next time they sign in, so tell those who are working now what changed, in a post with their names.',
    )
  },
  files() {
    if (!from) fail(USAGE)
    const all = sharedIn(filesOf(chosenTeam()))
    console.log(
      all.map(one => `${one.name}, ${sizeOf(one.size)}: ${one.path}`).join('\n') || 'No files yet.',
    )
  },
  'file-save'() {
    const sources = [
      ...attached,
      ...upload.map(one => uploadAt(folder, one)),
      ...posted.map(one => postedAt(folder, board, one)),
    ]
    if (!from || !sources.length) fail(USAGE)
    const team = chosenTeam()
    const saved = sources.map(one => share(filesOf(team), one).name)
    for (const one of upload) dropUpload(uploadAt(folder, one))
    refreshPages()
    console.log(`${team.name} keeps ${saved.join(', ')} for every session.`)
  },
  'file-drop'() {
    if (!from) fail(USAGE)
    if (!isUser && !isCoordinator(from))
      fail('Only the coordinator and the user remove a file of the team.')
    const name = positionals.slice(1).join(' ')
    const team = chosenTeam()
    unshare(filesOf(team), name)
    refreshPages()
    console.log(`Removed ${name} from the files of ${team.name}.`)
  },
  mind() {
    const {
      act,
      name,
      session: id = board,
      line,
      skill,
      about: says,
      text: said,
      team: slug,
    } = cleanAll(JSON.parse(readFileSync(0, 'utf8')))
    const team = slug && teamsHere().find(one => one.slug === slug)
    if (slug && (!team || !String(act).startsWith('skill'))) fail('Nothing was changed.')
    const folder = team
      ? homeOfTeam(team)
      : mindOf(calledHere(name) ?? fail(`There is no member called ${name}.`))

    const acts = {
      keep: () => {
        if (!teamOf(name)) fail('Only members of a saved team can keep a line for every session.')
        keepLine(folder, id, line)
        return `${calledHere(name)} keeps this line in every session.`
      },
      unkeep: () => releaseLine(folder, line) || 'The line is back in the session it came from.',
      'kept-edit': () => editKept(folder, line, said) || 'Saved the line.',
      'kept-drop': () => dropKept(folder, line) || 'Deleted the line.',
      handover: () => saveHandover(folder, id, said) && 'Saved the handover.',
      'handover-drop': () => {
        dropHandover(folder, id)
        if (id === board)
          write({
            type: 'memory',
            key: randomUUID(),
            kind: 'handover-drop',
            member: calledHere(name),
          })
        return 'Deleted the handover.'
      },
      edit: () => editLine(folder, id, line, said) && 'Saved the line.',
      drop: () => dropLine(folder, id, line) && 'Deleted the line.',
      skill: () =>
        (skillIn(folder, skill) ?? fail(`There is no skill called ${skill}.`)) &&
        saveSkill(folder, skillIn(folder, skill).session || board, skill, {
          about: says,
          body: said,
        }) &&
        `Saved the skill ${skill}.`,
      'skill-new': () => {
        if (!team) fail('Members write their own skills.')
        if (skillIn(folder, skill)) fail(`${team.name} already has a skill called ${skill}.`)
        saveSkill(folder, board, skill, { about: says, body: said })
        return `Saved the skill ${skill}.`
      },
      'skill-drop': () => dropSkill(folder, skill) || `Deleted the skill ${skill}.`,
    }

    if (!Object.hasOwn(acts, act)) fail('Nothing was changed.')
    const did = acts[act]()
    noted('user')
    console.log(did)
  },
}

const command = positionals[0] ?? ''
const usual = Object.hasOwn(commands, command) ? commands[command] : fail(USAGE)
const own = boardPort.commands[command]
const { key: _, ...shown } = structuredClone(values)
const run = own
  ? () => own({ run: usual, board, from, args: positionals.slice(1), values: shown })
  : usual

if (Object.hasOwn(userChecks, command)) userChecks[command]()

try {
  await run()
} catch (error) {
  if (!(error instanceof Refused)) throw error
  fail(error.message)
}
