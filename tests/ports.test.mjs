import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, test } from 'node:test'
import { promisify } from 'node:util'

import { boardIdFor } from '../scripts/ids.mjs'
import { KNOWN, portIn, sessionIn } from '../scripts/port.mjs'
import { skillsFor } from '../scripts/skills.mjs'

const root = resolve(import.meta.dirname, '..')

const variablesOf = port => {
  const names = []
  port.sessionIn(new Proxy({}, { get: (_, name) => void names.push(name) }))
  return names
}
const shellOf = (port, id) => Object.fromEntries(variablesOf(port).map(name => [name, id]))
const VARIABLES = ['OTHER_SESSION', ...KNOWN.flatMap(variablesOf)]

const home = () => {
  const folder = mkdtempSync(join(tmpdir(), 'forum port '))
  mkdirSync(join(folder, '.claude'))
  return folder
}

const clean = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !VARIABLES.includes(name)),
)

const run = (at, folder, shell, file, args, input) =>
  execFileSync(process.execPath, [join(at, 'scripts', file), ...args], {
    cwd: folder,
    encoding: 'utf8',
    env: { ...clean, HOME: folder, USERPROFILE: folder, ...shell },
    input,
    stdio: 'pipe',
    maxBuffer: 64 * 1024 * 1024,
  }).trim()

const later = promisify(execFile)

const soon = async (at, folder, shell, file, args, input) => {
  const running = later(process.execPath, [join(at, 'scripts', file), ...args], {
    cwd: folder,
    env: { ...clean, HOME: folder, USERPROFILE: folder, ...shell },
    maxBuffer: 64 * 1024 * 1024,
  })
  running.child.stdin.end(input)
  return (await running).stdout.trim()
}

const refusal = act => {
  try {
    act()
  } catch (error) {
    return error.stderr
  }
  return assert.fail('It was not refused.')
}

const boardOf = (folder, id, port = KNOWN[0]) =>
  readFileSync(join(folder, `.${port.id}`, 'bulletins', `${id}.jsonl`), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))

const asUser = () => ['--from', 'User', '--key', randomUUID()]
const post = ['new', '--from', 'Ann', '--section', 'notes', '--title', 'T', '--text', 'Hello']

const OTHER = `export const PORT = {
  id: 'other',
  name: 'Other',
  canWake: false,
  hasLimits: false,
  longestWait: 50,
  models: ['big', 'small'],
  words: { ask: 'a card', start: 'a bell' },
  modelHelp: 'Ask for big or small.',
  coordinator: 'Run it like a ship.',
  efforts: ['some', 'lots'],
  promotesTo: 'big',
  agentCache: [],
  cacheNote: '',
  sessionIn: env => env.OTHER_SESSION ?? '',
  commands: {
    threads: async ({ run, board, args }) => {
      console.log('on ' + board + ' with ' + args.length)
      await run()
    },
    shouts: () => console.log('replaced'),
    ...Object.fromEntries(
      ['shout', 'phone', 'rename', 'order', 'profile', 'mind', 'permit', 'edit', 'pin', 'unpin', 'coordinator-text', 'follow'].map(
        name => [name, given => console.log('port: ' + Object.values(given.values).join())],
      ),
    ),
    reply: async ({ run, values }) => {
      console.log('key: ' + values.key)
      Object.assign(values, { from: 'User', key: 'forged' })
      await run()
    },
  },
  teamCommands: {
    hire: async ({ run, input }) => {
      if (!input().agent) throw new Error('Say which agent they run on.')
      await run()
    },
  },
}
`

const withOther = (change = code => code) => {
  const at = mkdtempSync(join(tmpdir(), 'forum other '))
  for (const part of ['scripts', 'ports', '.claude-plugin'])
    cpSync(join(root, part), join(at, part), { recursive: true })
  mkdirSync(join(at, 'ports', 'other'))
  writeFileSync(join(at, 'ports', 'other', 'port.mjs'), change(OTHER))
  const list = join(at, 'scripts', 'port.mjs')
  writeFileSync(
    list,
    `import { PORT as other } from '../ports/other/port.mjs'\n${readFileSync(list, 'utf8').replace(
      /export const KNOWN = \[([^\]]*)\]/,
      'export const KNOWN = [$1, other]',
    )}`,
  )
  return at
}

const pageOf = (at, folder, shell, id) =>
  run(at, folder, shell, 'bulletin.mjs', ['html', '--session', id, '--link', `/${id}/download`])

const modelsIn = page => /data-models="([^"]*)"/.exec(page)?.[1]
const effortsIn = page =>
  [
    ...(/<select data-field="effort">(.*?)<\/select>/.exec(page)?.[1] ?? '').matchAll(
      /value="(\w*)"/g,
    ),
  ]
    .map(([, value]) => value)
    .filter(Boolean)
const appIn = page => /<body id="page" data-app="([^"]*)"/.exec(page)?.[1]

test('every port in the list has its folder and says everything a port has to', () => {
  const folders = readdirSync(join(root, 'ports')).filter(name =>
    existsSync(join(root, 'ports', name, 'port.mjs')),
  )
  assert.deepEqual(KNOWN.map(one => one.id).sort(), folders.sort())
  assert.equal(KNOWN[0].id, 'claude')
  assert.equal(new Set(VARIABLES).size, KNOWN.length + 1, 'two ports read the same variable')
  assert.equal(new Set(KNOWN.map(one => one.name.toLowerCase())).size, KNOWN.length)

  for (const one of KNOWN) {
    for (const [field, type] of Object.entries({
      id: 'string',
      name: 'string',
      canWake: 'boolean',
      hasLimits: 'boolean',
      longestWait: 'number',
      promotesTo: 'string',
      cacheNote: 'string',
      sessionIn: 'function',
      commands: 'object',
      teamCommands: 'object',
      words: 'object',
      modelHelp: 'string',
    }))
      assert.equal(typeof one[field], type, `${one.id} needs ${field}`)
    for (const field of ['models', 'efforts', 'agentCache'])
      assert.ok(Array.isArray(one[field]), `${one.id} needs ${field}`)
    assert.equal(one.sessionIn({}), '', `${one.id} finds a session in an empty shell`)
    assert.equal(variablesOf(one).length, 1, `sessionIn of ${one.id} reads one variable of its own`)
    const board = randomUUID()
    assert.equal(
      one.sessionIn(shellOf(one, board)),
      board,
      `${one.id} hands a board id back as it is`,
    )
    if (one.id !== 'claude')
      assert.deepEqual(one.agentCache, [], 'only Claude has a saved cache choice so far')
    if (one.id !== 'claude')
      assert.match(one.sessionIn(shellOf(one, 'abc_123')), /^([0-9a-f-]{36})?$/)
  }
})

test('every port has install steps, and the list of ports links to them', () => {
  const page = (...path) => readFileSync(join(root, ...path), 'utf8')
  const linked = [...page('ports', 'README.md').matchAll(/\]\(([\w-]+)\/README\.md#install\)/g)]
  assert.deepEqual(linked.map(([, id]) => id).sort(), KNOWN.map(({ id }) => id).sort())
  for (const { id } of KNOWN) assert.match(page('ports', id, 'README.md'), /^## Install$/m)
  assert.match(page('README.md'), /\]\(ports\/README\.md\)/)
})

test('a session id always becomes the same board id', () => {
  assert.equal(boardIdFor('opencode', 'ses_abc'), 'ff0d5b9a-792d-56e7-8637-eb65513fc1fa')
  assert.notEqual(boardIdFor('other', 'ses_abc'), boardIdFor('opencode', 'ses_abc'))
  const board = randomUUID()
  assert.equal(boardIdFor('opencode', board), board)
  assert.equal(boardIdFor('opencode', undefined), '')
})

test('a board of each port shows its own name, models and efforts', () => {
  for (const port of KNOWN) {
    const folder = home()
    const shell = shellOf(port, randomUUID())
    const id = port.sessionIn(shell)
    run(root, folder, shell, 'bulletin.mjs', post)
    const lines = boardOf(folder, id, port)
    assert.equal(lines.filter(one => one.type === 'port').length, port.id === 'claude' ? 0 : 1)
    if (port.id !== 'claude') assert.deepEqual(lines[0], { type: 'port', port: port.id })

    const page = pageOf(root, folder, shell, id)
    assert.equal(appIn(page), port.name)
    assert.equal(modelsIn(page), port.models.join(' '))
    assert.deepEqual(effortsIn(page), port.efforts)
    const category = ['category', 'Plans', '--about', 'plans', '--from', port.name]
    assert.match(run(root, folder, shell, 'bulletin.mjs', category), /Created the category/)
  }
})

test('a Claude shell is asked first, and a blank Claude id is not a session', () => {
  const at = withOther()
  const [claude, other] = [randomUUID(), randomUUID()]
  const shell = { CLAUDE_CODE_SESSION_ID: claude, OTHER_SESSION: other }
  const folder = home()
  assert.equal(run(at, folder, shell, 'bulletin.mjs', ['board']), claude)
  const blanked = { CLAUDE_CODE_SESSION_ID: '', OTHER_SESSION: other }
  assert.equal(run(at, folder, blanked, 'bulletin.mjs', ['board']), other)
  assert.equal(sessionIn({}), '')
  assert.equal(portIn({}).id, 'claude')
})

test('each port keeps its boards in its own folder', () => {
  const at = withOther()
  const folder = home()
  const [claude, other] = [randomUUID(), randomUUID()]
  const claudePort = KNOWN.find(one => one.id === 'claude')
  const otherPort = { id: 'other' }
  const mine = { CLAUDE_CODE_SESSION_ID: claude }
  const theirs = { OTHER_SESSION: other }

  run(at, folder, mine, 'bulletin.mjs', post)
  run(at, folder, theirs, 'bulletin.mjs', post)
  assert.ok(boardOf(folder, claude, claudePort).every(one => one.type !== 'port'))
  assert.deepEqual(
    boardOf(folder, other, otherPort).map(one => one.type),
    ['port', 'thread'],
  )
  assert.equal(appIn(pageOf(at, folder, mine, claude)), 'Claude')
  assert.equal(appIn(pageOf(at, folder, theirs, other)), 'Other')
  assert.match(
    run(at, folder, theirs, 'bulletin.mjs', ['threads', '--session', claude]),
    /No threads\.$/,
  )
  assert.equal(existsSync(join(folder, '.other', 'bulletins', `${claude}.jsonl`)), false)
})

test('a board naming a port nobody knows is drawn as a Claude board', () => {
  const folder = home()
  const id = randomUUID()
  mkdirSync(join(folder, '.claude', 'bulletins'))
  writeFileSync(
    join(folder, '.claude', 'bulletins', `${id}.jsonl`),
    `${JSON.stringify({ type: 'port', port: '../../elsewhere' })}\n`,
  )
  assert.equal(appIn(pageOf(root, folder, {}, id)), 'Claude')
})

test('the page takes its cache choice, limits and coordinator from the port of the board', () => {
  const at = withOther()
  const folder = home()
  const [claude, other] = [randomUUID(), randomUUID()]
  run(at, folder, { CLAUDE_CODE_SESSION_ID: claude }, 'bulletin.mjs', post)
  run(at, folder, { OTHER_SESSION: other }, 'bulletin.mjs', post)
  writeFileSync(
    join(folder, '.claude', 'bulletins', 'usage.json'),
    JSON.stringify([{ kind: 'five_hour', percentUsed: 40 }]),
  )

  const mine = pageOf(at, folder, {}, claude)
  assert.match(mine, /class="usage"/)
  assert.match(mine, /What waking an agent costs/)
  assert.match(mine, /<option value="short">5 minutes<\/option>/)

  const theirs = pageOf(at, folder, { OTHER_SESSION: other }, other)
  assert.doesNotMatch(theirs, /class="usage"/)
  assert.doesNotMatch(theirs, /What waking an agent costs/)
  assert.equal(modelsIn(theirs), 'big small')
  assert.deepEqual(effortsIn(theirs), ['some', 'lots'])
})

test('a port that names its own sessions never takes a name from the transcripts', () => {
  const at = withOther()
  const port = join(at, 'ports', 'other', 'port.mjs')
  writeFileSync(
    port,
    readFileSync(port, 'utf8').replace('commands: {', "titleOf: () => '',\n  commands: {"),
  )
  const folder = home()
  const titles = [{ CLAUDE_CODE_SESSION_ID: randomUUID() }, { OTHER_SESSION: randomUUID() }].map(
    shell => {
      const id = shell.CLAUDE_CODE_SESSION_ID ?? shell.OTHER_SESSION
      const transcripts = join(
        folder,
        shell.CLAUDE_CODE_SESSION_ID ? '.claude' : '.other',
        'projects',
        'x',
      )
      mkdirSync(transcripts, { recursive: true })
      const title = JSON.stringify({ type: 'custom-title', customTitle: 'From a transcript' })
      writeFileSync(join(transcripts, `${id}.jsonl`), `${title}\n`)
      run(at, folder, shell, 'bulletin.mjs', post)
      return /<title>(.*?) - Bulletin forum<\/title>/.exec(pageOf(at, folder, shell, id))?.[1]
    },
  )
  assert.deepEqual(titles, ['From a transcript', 'Bulletin'])
})

test('a port wraps or replaces a command, and the rest run as usual', () => {
  const at = withOther()
  const folder = home()
  const id = randomUUID()
  const shell = { OTHER_SESSION: id }
  run(at, folder, shell, 'bulletin.mjs', post)
  assert.equal(
    run(at, folder, shell, 'bulletin.mjs', ['threads']),
    `on ${id} with 0\n#1 T - Ann, notes, 0 replies`,
  )
  assert.equal(run(at, folder, shell, 'bulletin.mjs', ['shouts']), 'replaced')
  assert.match(run(at, folder, shell, 'bulletin.mjs', ['read', '1']), /Ann: Hello/)
  assert.match(
    refusal(() =>
      run(at, folder, shell, 'bulletin.mjs', ['shout', '--from', 'Ann', '--text', 'x']),
    ),
    /Only the user writes in the shoutbox/,
  )
  assert.match(
    refusal(() =>
      run(at, folder, shell, 'bulletin.mjs', ['shout', '--from', 'User', '--text', 'x']),
    ),
    /User is the name of the person/,
  )
})

test('what only the user can do is refused before a port hears of it', () => {
  const at = withOther()
  const folder = home()
  const id = randomUUID()
  const shell = { OTHER_SESSION: id }
  const forum = (...args) => run(at, folder, shell, 'bulletin.mjs', args)
  const usual = (...args) =>
    run(at, folder, shell, 'bulletin.mjs', [...args, '--session', id, ...asUser()])
  forum(...post)
  usual('reply', '1', '--text', 'mine')
  const boardFile = join(folder, '.other', 'bulletins', `${id}.jsonl`)
  writeFileSync(
    boardFile,
    `${readFileSync(boardFile, 'utf8')}${JSON.stringify({ key: 'pin-user', at: new Date().toISOString(), from: 'User', type: 'pin', thread: 1, post: 2 })}\n`,
  )

  const tries = [
    ['shout', '--text', 'x'],
    ['phone'],
    ['rename', '--title', 'x'],
    ['order', 'notes'],
    ['profile', '--profile', '{}'],
    ['mind'],
    ['permit', 'Ann'],
    ['edit', '1', '2', '--text', 'x'],
    ['pin', '1', '1', '--replaces', '2'],
    ['unpin', '1', '2'],
    ['coordinator-text'],
    ['follow', '1'],
  ]
  const before = boardOf(folder, id, { id: 'other' })
  for (const given of tries) {
    assert.match(
      refusal(() => forum(...given, '--from', 'Ann')),
      /^(Only the user|The user pinned)/,
      given[0],
    )
    const [, , , key] = asUser()
    const heard = forum(...given, '--from', 'User', '--key', key)
    assert.match(heard, /^port: /, given[0])
    assert.ok(!heard.includes(key), given[0])
  }
  assert.deepEqual(boardOf(folder, id, { id: 'other' }), before)
  assert.match(forum('unpin', '1', '1', '--from', 'Ann'), /^port: /)
})

test('a port cannot change who wrote a post, or its key', () => {
  const at = withOther()
  const folder = home()
  const id = randomUUID()
  const forum = (...args) => run(at, folder, { OTHER_SESSION: id }, 'bulletin.mjs', args)
  forum(...post)

  const key = randomUUID()
  assert.match(
    forum('reply', '1', '--from', 'User', '--key', key, '--text', 'my words'),
    /^key: undefined\nReplied/,
  )
  forum('reply', '1', '--from', 'Ann', '--text', 'hers')
  const [, , mine, hers] = boardOf(folder, id, { id: 'other' })
  assert.deepEqual([mine.from, mine.key, mine.text], ['User', key, 'my words'])
  assert.equal(hers.from, 'Ann')
  assert.notEqual(hers.key, 'forged')
})

test('no command keeps a user check to itself, where a port could skip it', () => {
  const source = readFileSync(join(root, 'scripts', 'bulletin.mjs'), 'utf8')
  const bodies = source.slice(source.indexOf('\nconst commands = {'))
  assert.doesNotMatch(
    bodies,
    /!isUser\)\s*(?:return\s*)?fail|["'`](?:Only the user|The user pinned)/,
  )
})

test('the skills name no tool, use the port folder and say it in the words of the port', () => {
  for (const port of KNOWN) {
    for (const { name, text } of skillsFor('/x', port.id)) {
      assert.doesNotMatch(
        text.replaceAll(`~/.${port.id}/`, ''),
        /claude|opencode|AskUserQuestion|`(?:Agent|question|subagent)` tool|dystopian-team:/i,
        name,
      )
      if (name === 'dystopian-team-forum-teams') {
        assert.ok(text.includes(`~/.${port.id}/forum-teams`), name)
        if (port.id !== 'claude') assert.ok(!text.includes('~/.claude'), name)
      }
    }
  }
  for (const port of KNOWN) {
    const listed = run(root, home(), shellOf(port, randomUUID()), 'teams.mjs', ['list'])
    assert.ok(listed.includes(`You post as \`${port.name}\``), port.name)
    for (const word of Object.values(port.words)) assert.ok(listed.includes(word), word)
  }
})

test('a port changes a team command, and says how to choose models', () => {
  const at = withOther()
  const folder = home()
  const shell = { OTHER_SESSION: randomUUID() }
  const team = (args, given) =>
    run(at, folder, shell, 'teams.mjs', args, JSON.stringify(given ?? {}))
  const member = { name: 'Ann', model: 'small', role: 'scout' }
  team(['create'], { name: 'Rome', theme: 'r', members: [member] })

  assert.match(
    refusal(() => team(['hire', 'Rome'], { ...member, name: 'Bo' })),
    /which agent they run on/,
  )
  team(['hire', 'Rome'], { ...member, name: 'Bo', agent: 'general' })
  assert.match(team(['show', 'Rome']), /"name": "Bo"/)
  assert.match(team(['list']), /Choosing models: Ask for big or small\.\n\nHow to run a team/)
  assert.match(team(['list']), /Run it like a ship\.$/)
  assert.match(run(root, folder, {}, 'teams.mjs', ['list']), /the `Agent` tool accepts/)
})

test('a port that cannot wake never says it will', () => {
  const at = withOther()
  const folder = home()
  const id = randomUUID()
  const shell = { OTHER_SESSION: id }
  run(at, folder, shell, 'bulletin.mjs', post)
  run(at, folder, shell, 'bulletin.mjs', ['inbox', '--from', 'Bo'])
  assert.match(
    run(at, folder, shell, 'bulletin.mjs', ['wait', '1', '--from', 'Bo']),
    /Do something else, or finish/,
  )
  assert.ok(boardOf(folder, id, { id: 'other' }).every(one => one.type !== 'waiting'))
})

test('a subagent linked to the board posts on it without being told', () => {
  const at = withOther()
  const folder = home()
  const [main, child] = [randomUUID(), randomUUID()]
  run(at, folder, { OTHER_SESSION: main }, 'bulletin.mjs', post)
  mkdirSync(join(folder, '.other', 'bulletins', 'sessions'), { recursive: true })
  writeFileSync(join(folder, '.other', 'bulletins', 'sessions', child), main)
  run(at, folder, { OTHER_SESSION: child }, 'bulletin.mjs', [
    'reply',
    '1',
    '--from',
    'Bo',
    '--text',
    'Hi',
  ])
  assert.deepEqual(
    boardOf(folder, main, { id: 'other' }).map(one => one.type),
    ['port', 'thread', 'reply'],
  )
  assert.equal(existsSync(join(folder, '.other', 'bulletins', `${child}.jsonl`)), false)
})

test('every port name is taken, and a promotion uses the model of the port', () => {
  const at = withOther()
  const folder = home()
  const member = {
    name: 'Ann',
    model: 'small',
    role: 'junior scout',
    level: 'junior',
    agent: 'general',
  }
  const team = JSON.stringify({ name: 'Rome', theme: 'r', task: 't', members: [member] })
  const shell = { OTHER_SESSION: randomUUID() }
  run(at, folder, shell, 'teams.mjs', ['start'], team)
  for (const name of ['claude', 'Other'])
    assert.ok(
      refusal(() =>
        run(at, folder, shell, 'teams.mjs', ['hire', 'Rome'], JSON.stringify({ ...member, name })),
      ),
    )
  assert.match(
    run(at, folder, shell, 'teams.mjs', ['promote', 'Rome', 'Ann'], '{"reason":"checked"}'),
    /on big\.$/,
  )
})

test('a team can be saved on a computer that never ran Claude Code', () => {
  const folder = mkdtempSync(join(tmpdir(), 'forum bare '))
  const members = [{ name: 'Ann', model: 'sonnet', role: 'scout', agent: 'general' }]
  const team = JSON.stringify({ name: 'Rome', theme: 'r', members })
  run(root, folder, {}, 'teams.mjs', ['create'], team)
  assert.match(run(root, folder, {}, 'teams.mjs', ['list']), /Rome/)
  assert.match(run(root, folder, {}, 'teams.mjs', ['show', 'Rome']), /"agent": "general"/)
})

const commandsIn = file => {
  const source = readFileSync(join(root, 'scripts', file), 'utf8')
  const [, table] = /\nconst commands = \{\n([\s\S]*?)\n\}\n/.exec(source)
  return [...table.matchAll(/^  (?:async )?'?([a-z-]+)'?\(/gm)].map(([, name]) => name)
}

const takingOver = (field, body) => code =>
  code.replace(
    new RegExp(`\\b${field}: \\{[\\s\\S]*?\\n  \\},`),
    () => `${field}: new Proxy({}, { get: (_, name) => ${body} }),`,
  )

describe('a port that takes over every command', { concurrency: true }, () => {
  test('never sees the key of the user, and lets nobody borrow their name', async () => {
    const at = withOther(
      takingOver('commands', "given => console.log('port ' + name + ' ' + JSON.stringify(given))"),
    )
    const folder = home()
    const id = randomUUID()
    mkdirSync(join(folder, '.other', 'bulletins'), { recursive: true })
    const thread = { type: 'thread', key: 'first', from: 'Ann', title: 'T', text: 'Hello' }
    writeFileSync(
      join(folder, '.other', 'bulletins', `${id}.jsonl`),
      [{ type: 'port', port: 'other' }, thread].map(one => `${JSON.stringify(one)}\n`).join(''),
    )
    const names = commandsIn('bulletin.mjs')
    assert.ok(names.length > 40, 'the list of commands was not found')
    const before = boardOf(folder, id, { id: 'other' })
    await Promise.all(
      names.map(async name => {
        const forum = (...args) =>
          soon(at, folder, { OTHER_SESSION: id }, 'bulletin.mjs', [name, '1', '1', ...args])
        const key = randomUUID()
        const heard = await forum('--from', 'User', '--key', key, '--text', 'x')
        assert.ok(heard.startsWith(`port ${name} `), `${name}: ${heard}`)
        assert.ok(!heard.includes(key), `${name} showed the port the key`)
        await assert.rejects(forum('--from', 'user'), /name of the person/, name)
      }),
    )
    assert.deepEqual(boardOf(folder, id, { id: 'other' }), before)
  })

  test('has the usual team command behind each of its own', async () => {
    const at = withOther(
      takingOver('teamCommands', "async ({ run }) => { console.log('port ' + name); await run() }"),
    )
    const folder = home()
    const shell = { OTHER_SESSION: randomUUID() }
    const team = (args, given) =>
      soon(at, folder, shell, 'teams.mjs', args, JSON.stringify(given ?? {})).catch(error =>
        error.stdout.trim(),
      )
    const members = [{ name: 'Ann', model: 'small', role: 'scout' }]
    const made = await team(['create'], { name: 'Rome', theme: 'r', members })
    assert.match(made, /^port create\nSaved Rome/)
    assert.match(await team(['show', 'Rome']), /^port show\n\{[\s\S]*"name": "Ann"/)
    for (const name of commandsIn('teams.mjs'))
      assert.ok((await team([name, 'Rome', 'Ann'])).startsWith(`port ${name}`), name)
  })
})

const OWN_ANSWERS = code =>
  code
    .replace('canWake: false', 'canWake: true')
    .replace("promotesTo: 'big'", "promotesTo: ''")
    .replace(
      'commands: {',
      "titleOf: () => 'Named by the port',\n  continues: (before, now) => now.startsWith('cccccccc'),\n  commands: {",
    )

test("how long to wait, which session carries on and what it is called are the port's to say", () => {
  const at = withOther(OWN_ANSWERS)
  const folder = home()
  const id = randomUUID()
  const forum = (session, ...args) =>
    run(at, folder, { OTHER_SESSION: session }, 'bulletin.mjs', args)
  forum(id, ...post)

  const started = Date.now()
  for (const wanted of [[], ['--minutes', '9']])
    assert.match(forum(id, 'wait', '1', '--from', 'Ann', ...wanted), /so don't wait again/)
  assert.ok(Date.now() - started < 20_000, 'wait ran past the longest wait of the port')

  assert.equal(forum('cccccccc-0000-4000-8000-000000000001', 'board'), id)
  const apart = randomUUID()
  assert.equal(forum(apart, 'board'), apart)

  const page = forum(id, 'html', '--session', id)
  assert.match(page, /<title>Named by the port - Bulletin forum<\/title>/)
})

test('a port that names no model for a promotion keeps the one they have', () => {
  const at = withOther(OWN_ANSWERS)
  const folder = home()
  const team = (args, given) =>
    run(at, folder, { OTHER_SESSION: randomUUID() }, 'teams.mjs', args, JSON.stringify(given))
  const member = { name: 'Ann', model: 'small', role: 'junior scout', level: 'junior' }
  team(['start'], { name: 'Rome', theme: 'r', task: 't', members: [member] })
  assert.match(team(['promote', 'Rome', 'Ann'], { reason: 'checked' }), /on small\.$/)
})

const PICTURE =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const seedMemes = (folder, port = KNOWN[0]) => {
  const memes = join(folder, `.${port.id}`, 'bulletins', 'memes')
  mkdirSync(memes, { recursive: true })
  const list = [{ id: 'drake', name: 'Drake', lines: 2, keywords: [], example: { text: [] } }]
  writeFileSync(join(memes, 'templates.json'), JSON.stringify(list))
  writeFileSync(join(memes, 'drake.jpg'), Buffer.from(PICTURE, 'base64'))
  writeFileSync(join(memes, 'drake.yml'), '')
}

const boardFor = (port, folder = home()) => {
  const shell = shellOf(port, randomUUID())
  const script = (file, args, input) => soon(root, folder, shell, file, args, input)
  const forum = (...args) => script('bulletin.mjs', args)
  const team = (args, given) => script('teams.mjs', args, JSON.stringify(given ?? {}))
  const id = port.sessionIn(shell)
  const page = isLive =>
    forum('html', '--session', id, ...(isLive ? ['--link', `/${id}/download`] : []))
  return { port, folder, id, forum, team, page }
}

const openThread = (forum, from, title, text, section = 'notes') =>
  forum('new', '--from', from, '--section', section, '--title', title, '--text', text)

const ROME = {
  name: 'Rome',
  theme: 'Rome',
  task: 'Read the docs',
  members: [{ name: 'Ann', model: 'small', role: 'scout', agent: 'general' }],
}

describe('every port in the list', { concurrency: true }, () => {
  for (const port of KNOWN) {
    test(`${port.name}: agents post, answer and react, and read it back`, async () => {
      const { forum } = boardFor(port)
      await openThread(forum, 'Ann', 'Owls', 'Are they real, @Bo?')
      await forum('reply', '1', '--from', 'Bo', '--text', 'They are.')
      await forum('react', '1', '2', '--from', 'Ann', '--emoji', '🎉')
      const read = await forum('read', '1')
      assert.match(read, /Ann: Are they real, @Bo\?/)
      assert.match(read, /Bo: They are\./)
      assert.match(read, /🎉/)
      assert.match(await forum('threads'), /#1 Owls - Ann, notes, 1 repl/)
      assert.match(await forum('inbox', '--from', 'Bo'), /Are they real/)
      assert.match(await forum('inbox', '--from', 'Ann'), /They are\./)
    })

    test(`${port.name}: the brief is written once, and everyone hears what changed`, async () => {
      const { forum, page } = boardFor(port)
      await openThread(forum, 'Ann', 'Owls', 'Hello')
      const save = (from, text) => forum('brief', '--from', from, '--text', text)
      await assert.rejects(save('Ann', 'Mine now'), /Only the coordinator and the user/)
      assert.match(await forum('brief', '--from', 'Bo'), /has written no brief/)

      await save(port.name, 'Count the owls.\n\nWork at night.')
      const read = await forum('brief', '--from', 'Ann')
      assert.match(read, /You must take part/)
      assert.match(read, /Count the owls\.\n\nWork at night\./)
      assert.match(read, /bulletin\.mjs/)
      assert.doesNotMatch(read, /If you run the group\n|CLAUDE_PLUGIN_ROOT|name: how-to/)
      assert.match(await forum('inbox', '--from', 'Ann'), /Nothing new/)
      assert.match(await forum('inbox', '--from', 'Bo'), /has a brief that you haven't read/)

      await save(port.name, 'Count the owls.\n\nWork by day.\nStay warm.')
      const news = await forum('inbox', '--from', 'Ann')
      assert.match(news, /changed the brief\./)
      assert.match(
        news,
        /<changes>\n- Work at night\.\n\+ Work by day\.\n\+ Stay warm\.\n<\/changes>/,
      )
      assert.doesNotMatch(news, /Count the owls/)
      assert.match(await forum('inbox', '--from', 'Ann'), /Nothing new/)

      await forum('brief', ...asUser(), '--version', '2', '--text', 'Count the bats.')
      await assert.rejects(
        forum('brief', ...asUser(), '--version', '2', '--text', 'Late'),
        /changed the brief while you were writing/,
      )
      await assert.rejects(save(port.name, 'Owls again'), /The user changed the brief last/)
      const own = await forum('brief', '--from', port.name)
      assert.match(own, /Last changed by the user.*Count the bats\./s)
      assert.doesNotMatch(own, /You must take part/)
      assert.match(await save(port.name, 'Count the bats. And owls.'), /Changed the brief/)

      const [live, copy] = await Promise.all([page(true), page(false)])
      assert.match(live, /data-kind="brief"[^>]*data-text="Count the bats\. And owls\."/)
      assert.doesNotMatch(copy, /Count the bats/)
    })

    test(`${port.name}: a post says which number it got`, async () => {
      const { folder, forum } = boardFor(port)
      seedMemes(folder, port)
      await openThread(forum, 'Ann', 'Owls', 'Hello')
      assert.match(
        await forum('reply', '1', '--from', 'Bo', '--text', 'Hi'),
        /^Replied in #1 Owls, message 2\./,
      )
      assert.match(
        await forum(
          ...['meme', 'drake', '--thread', '1', '--from', 'Bo'],
          ...['--caption', 'no owls', '--caption', 'owls'],
        ),
        /^Posted Drake in #1 Owls, message 3\./,
      )
      assert.match(
        await forum(
          ...['ask', '1', '--from', 'Ann', '--text', 'Ship?', '--blocks', 'it'],
          ...['--option', 'Yes', '--option', 'No'],
        ),
        /^Asked the user in #1 Owls, message 4\./,
      )
    })

    test(`${port.name}: a question waits until the user answers it`, async () => {
      const { forum } = boardFor(port)
      await openThread(forum, 'Ann', 'Ship', 'Ready to go')
      await forum(
        ...['ask', '1', '--from', 'Ann', '--text', 'Ship it?', '--blocks', 'the release'],
        ...['--option', 'Yes', '--option', 'No'],
      )
      assert.match(await forum('questions'), /Ship it\?/)
      await forum('reply', '1', '--from', 'Bo', '--text', '@Ann I would')
      assert.match(await forum('questions'), /Ship it\?/)
      await forum('reply', '1', ...asUser(), '--text', '@Ann yes, ship it')
      assert.doesNotMatch(await forum('questions'), /Ship it\?/)
      assert.match(await forum('inbox', '--from', 'Ann'), /yes, ship it/)
    })

    test(`${port.name}: categories and memes`, async () => {
      const { folder, forum, page } = boardFor(port)
      seedMemes(folder, port)
      await forum('category', 'Plans', '--about', 'what comes next', '--from', port.name)
      await openThread(forum, 'Ann', 'Owls', 'Hello', 'Plans')
      assert.match(await forum('categories'), /Plans \(1 /)
      await forum(
        ...['reply', '1', '--from', 'Ann', '--meme', 'drake'],
        ...['--caption', 'no owls', '--caption', 'owls'],
      )
      assert.match(await forum('read', '1'), /Drake meme: no owls \/ owls/)
      assert.match(
        await page(false),
        /<img src="data:image\/(?:png|jpeg);base64,[^"]+" alt="Drake meme: no owls \/ owls"/,
      )
    })

    test(`${port.name}: memory, skills and the handover come back to their owner`, async () => {
      const { folder, forum, page } = boardFor(port)
      await openThread(forum, 'Ann', 'Owls', 'Hello')
      await forum(
        ...['remember', '--from', 'Ann', '--section', 'lesson', '--thread', '1'],
        ...['--text', 'Owls only answer at night'],
      )
      await forum('handover', '--from', 'Ann', '--text', 'Half of the owls are counted.')
      const how = join(folder, 'skill.md')
      writeFileSync(
        how,
        '## When to use\nCounting\n## Steps\nCount\n## Pitfalls\nBats\n## Check\nRecount',
      )
      await forum('skill-save', 'count', '--from', 'Ann', '--about', 'Counting owls', '--file', how)
      const inbox = await forum('inbox', '--from', 'Ann', '--role', 'scout')
      assert.match(inbox, /Owls only answer at night/)
      assert.match(inbox, /Half of the owls are counted\./)
      assert.match(inbox, /Counting owls/)
      await assert.rejects(forum('memory', 'Ann', '--from', 'Bo'), /private/)
      const [live, copy] = await Promise.all([page(true), page(false)])
      for (const own of ['Owls only answer at night', 'Half of the owls', 'Counting owls']) {
        assert.ok(live.includes(own), `the live page lost ${own}`)
        assert.ok(!copy.includes(own), `a copy holds ${own}`)
      }
    })

    test(`${port.name}: a team is started, joined and finished`, async () => {
      const { forum, team } = boardFor(port)
      await team(['start'], ROME)
      await team(['hire', 'Rome'], { name: 'Bo', model: 'small', role: 'scribe', agent: 'general' })
      assert.match(await team(['show', 'Rome']), /"name": "Bo"/)
      await openThread(forum, 'Ann', 'Owls', 'Hello')
      const rating = { rating: 5, note: 'Found the owls' }
      await team(['finish', 'Rome'], {
        outcome: 'done',
        summary: 'Counted',
        lessons: 'Go at night',
        members: { Ann: rating, Bo: rating },
      })
      const listed = await team(['list'])
      assert.match(listed, /Rome/)
      assert.ok(listed.includes(`You post as \`${port.name}\``))
      await assert.rejects(
        team(['hire', 'Rome'], { name: port.name, model: 'small', role: 'x', agent: 'general' }),
        /taken by the forum/,
      )
    })

    test(`${port.name}: the coordinator goes by the port's name`, async () => {
      const { forum } = boardFor(port)
      await openThread(forum, 'Ann', 'Owls', 'Hello')
      await forum('reply', '1', '--from', port.name, '--text', '@everyone stop')
      await assert.rejects(
        forum('reply', '1', '--from', 'Ann', '--text', '@everyone go'),
        /not allowed to tag @everyone/,
      )
    })

    test(`${port.name}: the live page knows its port, and a copy stands on its own`, async () => {
      const { forum, page } = boardFor(port)
      await openThread(forum, 'Ann', 'Owls at night', 'Are they <real>?')
      const [live, copy] = await Promise.all([page(true), page(false)])
      assert.equal(appIn(live), port.name)
      assert.equal(appIn(copy), undefined)
      for (const one of [live, copy]) {
        assert.match(one, /Owls at night/)
        assert.match(one, /Are they &lt;real&gt;\?/)
      }
      const tools = ['tools', 'save', 'tool alerts-tab', 'tool settings-open', 'tool me']
      for (const control of ['react-open', 'pin-it', 'to', 'rename', ...tools]) {
        assert.ok(live.includes(`class="${control}"`), `the live page lost ${control}`)
        assert.ok(!copy.includes(`class="${control}"`), `a copy holds ${control}`)
      }
      assert.doesNotMatch(copy, /<(?:script|link|img)[^>]+(?:src|href)="(?:https?:|\/)/)
    })

    test(`${port.name}: keeps its boards and teams in its own folder`, async () => {
      const writer = boardFor(port)
      await openThread(writer.forum, 'Ann', 'Owls', 'Are they real?')
      await writer.team(['create'], ROME)
      assert.ok(existsSync(join(writer.folder, `.${port.id}`, 'bulletins', `${writer.id}.jsonl`)))
      assert.ok(existsSync(join(writer.folder, `.${port.id}`, 'forum-teams', 'rome.json')))
      for (const other of KNOWN.filter(one => one !== port)) {
        const reader = boardFor(other, writer.folder)
        assert.equal(await reader.forum('threads'), 'No threads.')
        await assert.rejects(reader.team(['show', 'Rome']))
        const listed = await reader.team(['list'])
        assert.ok(!listed.includes('Rome'), other.name)
        assert.equal(
          existsSync(join(writer.folder, `.${other.id}`, 'bulletins', `${writer.id}.jsonl`)),
          false,
        )
      }
    })
  }
})

const OLD_BOARD = 'aaaaaaaa-0000-4000-8000-000000000001'
const WHEN = '2026-08-01T10:00:00.000Z'
const OLD_LINES = [
  { from: 'Claude', type: 'category', section: 'Plans', about: 'what we will do' },
  { from: 'Ann', type: 'thread', section: 'Plans', title: 'Old thread', text: 'Hello @Bo' },
  { from: 'Bo', type: 'reply', thread: 1, text: 'Hello back' },
  { from: 'Ann', type: 'react', thread: 1, post: 2, emoji: '👍' },
  {
    from: 'Ann',
    type: 'reply',
    thread: 1,
    text: 'Ship it?',
    question: { blocks: 'the release', options: ['Yes', 'No'] },
  },
  { from: 'User', type: 'reply', thread: 1, text: '@Ann yes' },
  { from: 'User', type: 'shout', text: 'lunch' },
  { from: 'Ann', type: 'member', role: 'reviewer' },
]
  .map((one, index) => `${JSON.stringify({ key: `old-${index}`, at: WHEN, ...one })}\n`)
  .join('')

const OLD_TEAM = {
  createdAt: WHEN,
  updatedAt: WHEN,
  name: 'Rome',
  theme: 'Rome',
  members: [{ name: 'Ann', model: 'sonnet', role: 'reviewer' }],
  runs: [
    {
      startedAt: WHEN,
      session: OLD_BOARD,
      task: 'Read',
      team: [{ name: 'Ann', role: 'reviewer', model: 'sonnet' }],
      outcome: 'running',
    },
  ],
  performance: {
    runs: 1,
    done: 0,
    partly: 0,
    failed: 0,
    unfinished: 0,
    running: 1,
    averageRating: null,
  },
}

const fromBefore = port => {
  const folder = home()
  const put = (path, text) => {
    const at = join(folder, `.${port.id}`, ...path.split('/'))
    mkdirSync(join(at, '..'), { recursive: true })
    writeFileSync(at, text)
  }
  put(`bulletins/${OLD_BOARD}.jsonl`, OLD_LINES)
  put('bulletins/person.json', JSON.stringify({ name: 'Zed' }))
  put('forum-teams/rome.json', JSON.stringify(OLD_TEAM))
  const line = { id: '1a2b3c4d', section: 'lesson', text: 'Read the old notes first', thread: '1' }
  put(
    `forum-teams/rome/members/ann/memory/${OLD_BOARD}.json`,
    JSON.stringify({
      lines: [{ ...line, at: WHEN }],
      savedAt: WHEN,
      handover: { text: 'Half way through the old notes.', at: WHEN },
    }),
  )
  put(
    'forum-teams/rome/members/ann/skills/read/SKILL.md',
    '---\nname: read\ndescription: "Earlier review"\n---\n\n## When to use\nReview\n',
  )
  return folder
}

describe('what was saved before there were ports', { concurrency: true }, () => {
  for (const port of KNOWN) {
    test(`${port.name} reads an old board, adds to it and leaves its old lines alone`, async () => {
      const { folder, forum, page } = boardFor(port, fromBefore(port))
      const on = ['--session', OLD_BOARD]
      assert.match(
        await forum('threads', ...on),
        /#1 Old thread - Ann \(reviewer\), Plans, 3 replies/,
      )
      assert.match(await forum('read', '1', ...on), /Bo: Hello back[\s\S]*👍[\s\S]*User: @Ann yes/)
      assert.match(await forum('shouts', ...on), /lunch/)
      assert.match(await forum('categories', ...on), /Plans \(1 /)
      assert.doesNotMatch(await forum('questions', ...on), /Ship it\?/)
      await forum('reply', '1', ...on, '--from', 'Bo', '--text', 'Still here')
      const now = readFileSync(
        join(folder, `.${port.id}`, 'bulletins', `${OLD_BOARD}.jsonl`),
        'utf8',
      )
      assert.ok(now.startsWith(OLD_LINES), 'an old line was changed')
      assert.doesNotMatch(now, /"type":"port"/)
      const shown = await forum('html', ...on, '--link', `/${OLD_BOARD}/download`)
      assert.equal(appIn(shown), port.name)
      assert.match(shown, /Zed/)
      assert.match(await page(false), /<html/)
    })

    test(`${port.name} finds an old team, its notes, its skill and its handover`, async () => {
      const { forum, team } = boardFor(port, fromBefore(port))
      assert.match(await team(['show', 'Rome']), /"model": "sonnet"/)
      assert.match(await team(['list']), /Rome/)
      const on = ['--session', OLD_BOARD]
      const inbox = await forum('inbox', ...on, '--from', 'Ann', '--role', 'reviewer')
      assert.match(inbox, /Read the old notes first/)
      assert.match(inbox, /Half way through the old notes\./)
      assert.match(inbox, /Earlier review/)
      await team(['hire', 'Rome'], { name: 'Bo', model: 'sonnet', role: 'scout', agent: 'general' })
      assert.match(await team(['show', 'Rome']), /"name": "Ann"[\s\S]*"name": "Bo"/)
    })
  }
})
