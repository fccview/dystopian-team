import assert from 'node:assert/strict'
import { execFile, execFileSync, spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { runInNewContext } from 'node:vm'

import { engineFor, useStandIn } from './stand-in.mjs'
import { SERVER, isNewer } from '../scripts/version.mjs'

const root = resolve(import.meta.dirname, '..')
useStandIn()
const inCore = path => import(pathToFileURL(join(root, 'core', path)).href)
const home = () => {
  const folder = mkdtempSync(join(tmpdir(), 'forum test '))
  mkdirSync(join(folder, '.claude'))
  return folder
}
const run = (folder, session, file, args, input) =>
  execFileSync(process.execPath, [join(root, 'scripts', file), ...args], {
    cwd: folder,
    encoding: 'utf8',
    env: { ...process.env, HOME: folder, USERPROFILE: folder, CLAUDE_CODE_SESSION_ID: session },
    input,
  }).trim()

test('the skills find their scripts outside the checkout', () => {
  const folder = home()
  for (const skill of ['start-forum', 'forum-teams', 'how-to']) {
    const text = readFileSync(join(root, 'skills', skill, 'SKILL.md'), 'utf8')
    const file = skill === 'how-to' ? 'bulletin.mjs' : 'teams.mjs'
    assert.ok(text.includes('node "${CLAUDE_PLUGIN_ROOT}/scripts/' + file + '"'))
    assert.doesNotMatch(text, /\.claude\/mods\//)
    const session = randomUUID()
    if (file === 'bulletin.mjs') assert.equal(run(folder, session, file, ['board']), session)
    else run(folder, session, file, ['list'])
  }
})

test('a continuation rejoins the board while an unrelated session starts its own', () => {
  const folder = home()
  const before = randomUUID()
  const now = randomUUID()
  const projects = join(folder, '.claude', 'projects', 'sample')
  const boards = join(folder, '.claude', 'bulletins')
  mkdirSync(projects, { recursive: true })
  mkdirSync(join(boards, 'sessions'), { recursive: true })
  writeFileSync(join(boards, `${before}.jsonl`), '')
  const event = { type: 'continued-in', continuedInSessionId: now }
  writeFileSync(join(projects, `${before}.jsonl`), JSON.stringify(event))
  const other = randomUUID()
  assert.equal(run(folder, other, 'bulletin.mjs', ['board']), other)
  assert.equal(run(folder, now, 'bulletin.mjs', ['board']), before)
  assert.equal(readFileSync(join(boards, 'sessions', now), 'utf8').trim(), before)
  writeFileSync(join(projects, `${before}.jsonl`), '')
  assert.equal(run(folder, now, 'bulletin.mjs', ['board']), before)
})

test('a returning member sees saved skills and can retrieve earlier notes', () => {
  const folder = home()
  const before = randomUUID()
  const now = randomUUID()
  const members = [{ name: 'Ann', model: 'sonnet', role: 'reviewer' }]
  const team = JSON.stringify({ name: 'Review', theme: 'Rome', task: 'Read', members })
  const inbox = ['inbox', '--from', 'Ann', '--role', 'reviewer']
  run(folder, before, 'teams.mjs', ['start'], team)
  const file = join(folder, 'notes.md')
  writeFileSync(
    file,
    '## When to use\nReview\n## Steps\nRead\n## Pitfalls\nTypos\n## Check\nReread',
  )
  run(folder, before, 'bulletin.mjs', [
    'skill-save',
    'read',
    '--from',
    'Ann',
    '--about',
    'Earlier review',
    '--file',
    file,
  ])
  assert.match(run(folder, before, 'bulletin.mjs', inbox), /Earlier review/)
  const note = 'Check the first paragraph for typos'
  run(folder, before, 'bulletin.mjs', [
    'new',
    '--from',
    'Ann',
    '--section',
    'notes',
    '--title',
    'Review',
    '--text',
    note,
  ])
  run(folder, before, 'bulletin.mjs', [
    'remember',
    '--from',
    'Ann',
    '--section',
    'lesson',
    '--thread',
    '1',
    '--text',
    note,
  ])
  run(folder, now, 'teams.mjs', ['start'], team)
  const welcome = run(folder, now, 'bulletin.mjs', inbox)
  assert.match(welcome, /Earlier review/)
  assert.match(welcome, /1 earlier session/)
  const memory = ['memory', '--from', 'Ann']
  assert.ok(run(folder, now, 'bulletin.mjs', [...memory, '--sessions']).includes(before))
  assert.ok(run(folder, now, 'bulletin.mjs', [...memory, '--board', before]).includes(note))
  assert.match(run(folder, now, 'bulletin.mjs', ['skill', 'read', '--from', 'Ann']), /Reread/)
  assert.match(run(folder, now, 'bulletin.mjs', ['skills', '--from', 'Ann']), /Earlier review/)
})

test('a local app gets its icon from its homepage and the result is cached', async t => {
  const { iconsFor } = await import('../scripts/icons.mjs')
  const folder = home()
  writeFileSync(join(folder, 'list.json'), JSON.stringify({ grafana: 'svg' }))
  writeFileSync(join(folder, 'grafana.svg'), '<svg></svg>')
  const requests = []
  const server = createServer((request, response) => {
    requests.push(request.url)
    response.end('<title>Grafana</title>')
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  t.after(() => server.close())
  const host = `127.0.0.1:${server.address().port}`
  const links = [`http://${host}/dashboard?view=private`]
  const first = await iconsFor(folder, links)
  assert.deepEqual(requests, ['/'])
  assert.equal(first.hosts[host], 'grafana')
  assert.ok(first.pictures.grafana)
  const second = await iconsFor(folder, links)
  assert.equal(second.hosts[host], 'grafana')
  assert.deepEqual(requests, ['/'])
})

test('the page server answers with the version of the plugin', async t => {
  const folder = home()
  const { version } = JSON.parse(readFileSync(join(root, '.claude-plugin', 'plugin.json'), 'utf8'))
  const port = await new Promise(resolve => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
  const server = spawn(process.execPath, [join(root, 'scripts', 'serve.mjs'), String(port)], {
    env: { ...process.env, HOME: folder, USERPROFILE: folder },
    stdio: 'ignore',
  })
  t.after(() => server.kill())
  const health = async (tries = 50) => {
    try {
      return await (await fetch(`http://127.0.0.1:${port}/health`)).text()
    } catch (error) {
      if (!tries) throw error
      await new Promise(done => setTimeout(done, 100))
      return health(tries - 1)
    }
  }
  assert.equal(await health(), `bulletin-${version}`)
  assert.equal(
    (await fetch(`http://127.0.0.1:${port}/health`)).headers.get('x-dystopian-port'),
    'claude',
  )
  const session = randomUUID()
  const post = ['--from', 'Ann', '--section', 'x', '--title', 'T', '--text', 'Hi']
  run(folder, session, 'bulletin.mjs', ['new', ...post])
  const page = await fetch(`http://127.0.0.1:${port}/${session}`)
  assert.deepEqual([page.status, page.headers.get('content-encoding')], [200, null])
})

test('the user puts categories in order, and nobody else can', () => {
  const folder = home()
  const session = randomUUID()
  const board = args => run(folder, session, 'bulletin.mjs', args)
  const asUser = () => ['--from', 'User', '--key', randomUUID()]
  for (const name of ['Plans', 'Bugs'])
    board(['category', name, '--from', 'Claude', '--about', 'Work'])
  board(['new', ...asUser(), '--section', 'loose', '--title', 'One', '--text', 'Hello'])
  board(['order', ...asUser(), '--', 'loose', 'Bugs', 'Plans', 'Unknown'])
  const names = board(['categories'])
    .split('\n')
    .map(line => line.split(' (')[0])
  assert.deepEqual(names, ['loose', 'Bugs', 'Plans', 'Archive'])
  assert.throws(() => board(['order', '--from', 'Claude', '--', 'Plans']), /Only the user/)
  board(['move', '1', ...asUser(), '--section', 'Plans'])
  assert.match(board(['categories']), /Plans \(1 threads\)/)
})

test('a team gets a new name and badge, and answers to its old name', () => {
  const folder = home()
  const session = randomUUID()
  const teams = (args, input) =>
    run(folder, session, 'teams.mjs', args, input && JSON.stringify(input))
  const show = name => JSON.parse(teams(['show', name]))
  const members = [
    { name: 'Ann', model: 'opus', role: 'lead' },
    { name: 'Bob', model: 'sonnet', role: 'scout', reportsTo: 'Ann' },
  ]
  teams(['start'], { name: 'Rome', theme: 'Rome', task: 'One', members })
  teams(['create'], { name: 'Other', theme: 'None', members })
  teams(['rename', 'Rome'], { name: 'The Senate', badge: 'crown' })
  teams(['rename', 'The Senate'], { lead: 'Ann', name: 'Scouts', badge: 'layout' })
  assert.deepEqual(show('Rome'), show('The Senate'))
  const { name, badge, members: saved } = show('Rome')
  assert.deepEqual([name, badge], ['The Senate', 'crown'])
  assert.deepEqual(saved[0].crew, { name: 'Scouts', badge: 'layout' })
  assert.throws(() => teams(['rename', 'Rome'], { name: 'other' }), /already a team/)
  assert.throws(() => teams(['rename', 'Rome'], { badge: 'nope' }), /The badge is one of/)
  assert.throws(() => teams(['rename', 'Rome'], { name: ' ' }), /needs a name/)
  teams(['start'], { name: 'Rome', task: 'Two', members: ['Ann'] })
  assert.equal(show('Rome').name, 'The Senate')
  const replacement = { name: 'Cleo', model: 'opus', role: 'lead' }
  teams(['leave', 'Rome', 'Ann'], { how: 'retired', replacement })
  assert.deepEqual(show('Rome').members.at(-1).crew, { name: 'Scouts', badge: 'layout' })
  teams(['rename', 'Rome'], { lead: 'Cleo', name: '', badge: '' })
  assert.deepEqual(show('Rome').members.at(-1).crew, {})
})

test('a nickname is only for show, and never somebody else', () => {
  const folder = home()
  const session = randomUUID()
  const teams = (args, input) =>
    run(folder, session, 'teams.mjs', args, input && JSON.stringify(input))
  const members = [
    { name: 'Ann', model: 'opus', role: 'lead' },
    { name: 'Bob', model: 'sonnet', role: 'scout', reportsTo: 'Ann' },
  ]
  const nickname = (name, given) => teams(['nickname', 'Rome', name], { nickname: given })
  teams(['start'], { name: 'Rome', theme: 'Rome', task: 'One', members })
  nickname('Ann', 'The Boss')
  const [ann] = JSON.parse(teams(['show', 'Rome'])).members
  assert.deepEqual([ann.name, ann.nickname], ['Ann', 'The Boss'])
  assert.throws(() => nickname('Bob', 'ann'), /already somebody/)
  assert.throws(() => nickname('Bob', 'the boss'), /already somebody/)
  assert.throws(() => nickname('Bob', 'Claude'), /taken by the forum/)
  const post = ['--section', 'x', '--title', 'T', '--text', 'Ask @Ann']
  run(folder, session, 'bulletin.mjs', ['new', '--from', 'Ann', ...post])
  const page = run(folder, session, 'bulletin.mjs', ['html'])
  assert.match(page, /@The Boss</)
  assert.match(page, /The Boss&#39;s team/)
  assert.match(page, /class="team-chip"[^>]*>.*?Rome/)
  const live = run(folder, session, 'bulletin.mjs', ['html', '--link', '/x'])
  assert.match(live, /mate-edit"[^>]* data-name="Bob" data-team="Rome"/)
  assert.match(live, /class="move"/)
  assert.doesNotMatch(page, /class="move"|class="button staff|class="box me-box/)
  assert.match(run(folder, session, 'bulletin.mjs', ['read', '1']), /Ann: Ask @Ann/)
  nickname('Ann', '')
  assert.equal(JSON.parse(teams(['show', 'Rome'])).members[0].nickname, undefined)
})

test('somebody gets another lead, job or team, and comes back the way you want', () => {
  const folder = home()
  const session = randomUUID()
  const teams = (args, input) =>
    run(folder, session, 'teams.mjs', args, input && JSON.stringify(input))
  const bulletin = (...args) => run(folder, session, 'bulletin.mjs', args)
  const edit = (name, changes, team = 'Rome') => teams(['edit', team, name], changes)
  const saved = (name, team = 'Rome') =>
    JSON.parse(teams(['show', team])).members.find(one => one.name === name)
  const member = (name, reportsTo, more) => ({
    name,
    model: 'opus',
    role: 'scout',
    ...(reportsTo && { reportsTo }),
    ...more,
  })
  const crew = [member('Ann'), member('Bob', 'Ann'), member('Cleo', 'Bob'), member('Dora', 'Ann')]
  const start = (name, members) => teams(['start'], { name, theme: 'None', task: 'One', members })
  start('Rome', crew)
  start('Launch', [member('Zoe')])

  assert.match(edit('Dora', { reportsTo: 'bob', role: 'tester', level: 'mid' }), /reports to Bob/)
  const { reportsTo, role, level, model } = saved('Dora')
  assert.deepEqual([reportsTo, role, level, model], ['Bob', 'tester', 'mid', 'opus'])
  edit('Dora', { reportsTo: '', level: '' })
  assert.deepEqual([saved('Dora').reportsTo, saved('Dora').level], [undefined, undefined])
  edit('Dora', { gender: 'male', look: { hair: 'bald', beard: null } })
  assert.deepEqual([saved('Dora').gender, saved('Dora').look.hair], ['male', 'bald'])

  assert.throws(() => edit('Ann', { reportsTo: 'Cleo' }), /Cleo works under Ann/)
  assert.throws(() => edit('Ann', { reportsTo: 'Ann' }), /to themselves/)
  assert.throws(() => edit('Ann', { reportsTo: 'Zoe' }), /no member called "Zoe"/)
  assert.throws(() => edit('Ann', { name: 'Zed' }), /"name" can't be changed/)
  assert.throws(() => edit('Ann', { role: ' ' }), /role can't be empty/)
  assert.throws(() => edit('Ann', {}), /at least one thing/)
  assert.throws(() => edit('Ann', { team: 'Nowhere' }), /no team called/)

  bulletin('new', '--from', 'Bob', '--section', 'x', '--title', 'T', '--text', 'Hi')
  const lesson = 'Read the notes before you start'
  bulletin('remember', '--from', 'Bob', '--section', 'lesson', '--thread', '1', '--text', lesson)
  assert.match(edit('Bob', { team: 'Launch', reportsTo: 'Zoe' }), /Cleo now reports to Ann/)
  assert.deepEqual([saved('Bob').status, saved('Bob').movedTo], ['moved', 'launch'])
  assert.deepEqual([saved('Bob', 'Launch').reportsTo, saved('Cleo').reportsTo], ['Zoe', 'Ann'])
  assert.match(bulletin('memory', '--from', 'Bob'), /Read the notes/)
  assert.match(bulletin('html'), /Moved to Launch/)
  assert.throws(() => edit('Bob', { role: 'x' }), /moved to Launch/)
  assert.throws(() => teams(['rehire', 'Rome', 'Bob']), /moved to Launch/)
  assert.throws(() => start('Rome', ['Bob']), /moved to Launch/)
  edit('Bob', { team: 'Rome', reportsTo: 'Ann' }, 'Launch')
  assert.deepEqual([saved('Bob').status, saved('Bob').moves.length], [undefined, 2])
  assert.match(bulletin('memory', '--from', 'Bob'), /Read the notes/)

  edit('Cleo', { reportsTo: 'Bob' })
  const leave = name => teams(['leave', 'Rome', name], { how: 'retired' })
  leave('Bob')
  teams(['rehire', 'Rome', 'Bob'])
  assert.deepEqual([saved('Bob').reportsTo, saved('Cleo').reportsTo], ['Ann', 'Bob'])
  leave('Bob')
  teams(['rehire', 'Rome', 'Bob'], { reportsTo: 'Dora' })
  assert.deepEqual([saved('Bob').status, saved('Bob').reportsTo], [undefined, 'Dora'])
  leave('Dora')
  assert.throws(() => teams(['edit', 'Rome', 'Dora'], { team: 'Launch' }), /Bring them back/)
  teams(['rehire', 'Rome', 'Dora'], { team: 'Launch' })
  assert.deepEqual([saved('Dora').status, saved('Dora', 'Launch').status], ['moved', undefined])
})

test('somebody who moved to a team that is not on this board keeps their memory', () => {
  const folder = home()
  const session = randomUUID()
  const teams = (args, input) => run(folder, session, 'teams.mjs', args, JSON.stringify(input))
  const bulletin = (...args) => run(folder, session, 'bulletin.mjs', args)
  const member = name => ({ name, model: 'opus', role: 'scout' })
  teams(['start'], {
    name: 'Rome',
    theme: 'None',
    task: 'One',
    members: ['Ann', 'Bob'].map(member),
  })
  teams(['create'], { name: 'Launch', theme: 'None', members: [member('Zoe')] })
  bulletin('new', '--from', 'Bob', '--section', 'x', '--title', 'T', '--text', 'Hi')
  const lesson = ['--section', 'lesson', '--thread', '1', '--text']
  bulletin('remember', '--from', 'Bob', ...lesson, 'Read the notes before you start')
  teams(['edit', 'Rome', 'Bob'], { team: 'Launch' })
  bulletin('remember', '--from', 'Bob', ...lesson, 'Ask before you delete anything')
  const memory = bulletin('memory', '--from', 'Bob')
  assert.match(memory, /Read the notes/)
  assert.match(memory, /Ask before/)
  assert.ok(!existsSync(join(folder, '.claude', 'forum-teams', 'rome', 'members', 'bob')))
  const live = bulletin('html', '--link', '/x')
  assert.match(live, /<span class="status gone">Moved<\/span>/)
  assert.doesNotMatch(live, /mate-(?:edit|back)"[^>]* data-name="Bob"/)
})

test('somebody in two teams shows both, and then their role', () => {
  const folder = home()
  const session = randomUUID()
  const members = [{ name: 'Ann', model: 'opus', role: 'scout' }]
  const start = name =>
    run(
      folder,
      session,
      'teams.mjs',
      ['start'],
      JSON.stringify({ name, theme: 'None', task: 'One', members }),
    )
  start('Rome')
  start('Launch')
  const page = run(folder, session, 'bulletin.mjs', ['html'])
  const [, chips] = page.match(/<div class="chips">(.*?)<\/div>/s)
  const labels = [...chips.matchAll(/<span[^>]*>([^<]+)</g)].map(([, text]) => text)
  assert.deepEqual(labels, ['Rome', 'Launch', 'scout'])
})

test('a named group comes first, has its own page, and chips can be hidden', () => {
  const folder = home()
  const session = randomUUID()
  const teams = (args, input) => run(folder, session, 'teams.mjs', args, JSON.stringify(input))
  const page = () => run(folder, session, 'bulletin.mjs', ['html'])
  const chipsOf = html =>
    [
      ...html
        .match(/id="member-bob">.*?<div class="chips">(.*?)<\/div>/s)[1]
        .matchAll(/#([\w-]+)"/g),
    ].map(([, id]) => id)
  const bob = { name: 'Bob', model: 'sonnet', role: 'scout' }
  const members = [
    { name: 'Ann', model: 'opus', role: 'lead' },
    { ...bob, reportsTo: 'Ann' },
  ]
  teams(['start'], { name: 'Launch', theme: 'None', task: 'One', members: [bob] })
  teams(['start'], { name: 'Rome', theme: 'None', task: 'One', members })
  assert.deepEqual(chipsOf(page()), ['team-launch', 'team-rome'])
  teams(['rename', 'Rome'], { lead: 'Ann', name: 'Scouts' })
  teams(['rename', 'Rome'], { name: 'The Senate' })
  const drawn = page()
  assert.deepEqual(chipsOf(drawn), ['group-rome-ann', 'team-launch'])
  for (const id of ['group-rome-ann', 'team-launch', 'team-rome'])
    assert.equal(drawn.split(`<section class="view" id="${id}">`).length, 2)
  const kept = join(folder, '.claude', 'bulletins', 'person.json')
  writeFileSync(kept, JSON.stringify({ hidesTeams: true }))
  assert.doesNotMatch(page(), /class="team-chip"/)
  assert.match(page(), /class="role"/)
})

test('an avatar style is for everyone, and saving it keeps the rest of the profile', () => {
  const folder = home()
  const session = randomUUID()
  const bulletin = (...args) => run(folder, session, 'bulletin.mjs', args)
  const save = changes =>
    bulletin(
      'profile',
      '--from',
      'User',
      '--key',
      randomUUID(),
      `--profile=${JSON.stringify(changes)}`,
    )
  const facesOf = html => [...html.matchAll(/--face:url\(([^)]+)\)/g)].map(([, face]) => face)
  bulletin('new', '--from', 'Ann', '--section', 'x', '--title', 'T', '--text', 'Hi')
  save({ name: 'Zed', hasCrown: false })
  const plain = readFileSync(join(folder, '.claude', 'bulletins', 'person.json'), 'utf8')
  const before = facesOf(bulletin('html'))
  save({ style: 'robots', hidesTeams: true })
  const after = facesOf(bulletin('html'))
  assert.equal(after.length, before.length)
  assert.ok(after.every((face, index) => face !== before[index]))
  const kept = join(folder, '.claude', 'bulletins', 'person.json')
  const { name, hasCrown, hidesTeams, style } = JSON.parse(readFileSync(kept, 'utf8'))
  assert.deepEqual([name, hasCrown, hidesTeams, style], ['Zed', false, true, 'robots'])
  save({ name: 'Zoe' })
  assert.deepEqual(facesOf(bulletin('html')), after)
  save({ style: 'mixed' })
  const mixed = facesOf(bulletin('html'))
  assert.deepEqual(facesOf(bulletin('html')), mixed)
  const offered = JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '--eval',
        `import { avatarsFor } from ${JSON.stringify(pathToFileURL(join(root, 'scripts', 'person.mjs')).href)}
        console.log(JSON.stringify(avatarsFor(${JSON.stringify(join(folder, '.claude', 'bulletins'))}, 7).avatars))`,
      ],
      { encoding: 'utf8' },
    ),
  )
  assert.equal(new Set(offered.map(one => one.style)).size, 11)
  const picked = ['robots', 'aliens'].map(wanted => {
    const { gender, look } = offered[0]
    save({ avatar: { gender, look, style: wanted } })
    save({ name: 'Zoe' })
    assert.equal(JSON.parse(readFileSync(kept, 'utf8')).avatar.style, wanted)
    return facesOf(bulletin('html'))
  })
  assert.equal(picked[0].filter((face, index) => face !== picked[1][index]).length, 1)
  assert.throws(
    () => save({ avatar: { ...offered[0], style: 'mixed' } }),
    /Pick one of the avatars/,
  )
  save({ avatar: JSON.parse(plain).avatar })
  save({ style: 'classic' })
  assert.deepEqual(facesOf(bulletin('html')), before)
  assert.throws(() => save({ style: 'nope' }), /Pick one of the avatar styles/)
})

test('the member list can be sorted by every column, and filtered on the live page', () => {
  const folder = home()
  const session = randomUUID()
  const bulletin = (...args) => run(folder, session, 'bulletin.mjs', args)
  bulletin('new', '--from', 'Ann', '--section', 'x', '--title', 'T', '--text', 'Hi')
  bulletin('reply', '1', '--from', 'Bob', '--text', 'Hello')
  const page = bulletin('html')
  const list = page.match(/<table class="box here">.*?<\/table>/s)[0]
  const headers = [...list.matchAll(/<th [^>]*>([^<]+)/g)].map(([, label]) => label)
  const choices = [...list.matchAll(/data-by="([^"]*)"/g)].map(([, label]) => label)
  assert.deepEqual(choices, ['', ...headers])
  assert.deepEqual(
    [...list.matchAll(/data-place="(\d+)"/g)].map(([, place]) => place),
    ['0', '1'],
  )
  assert.doesNotMatch(list, /data-show|data-online/)
})

test('only the user says how their teams are run, and an update never overwrites it', async () => {
  const folder = home()
  const board = randomUUID()
  const said = ['--section', 'x', '--title', 'T', '--text', 'Hi']
  const kept = join(folder, '.claude', 'forum-teams', '.settings', 'coordinator.json')
  const list = () => run(folder, board, 'teams.mjs', ['list'])
  const save = (text, ...who) =>
    run(folder, board, 'bulletin.mjs', ['coordinator-text', ...who], JSON.stringify({ text }))
  const user = () => ['--from', 'User', '--key', randomUUID()]
  const page = (...more) =>
    run(folder, board, 'bulletin.mjs', ['html', '--session', board, ...more])
  run(folder, board, 'bulletin.mjs', ['new', '--from', 'Ann', ...said])

  assert.match(list(), /How to run a team\. .*who counts as the user.*The person chooses the team/s)
  assert.throws(() => save('Mine now', '--from', 'Ann'), /Only the user changes how/)
  assert.throws(() => save('Mine now'), /Only the user changes how/)
  assert.ok(!existsSync(kept))

  const { readWeb } = await inCore('board/web.ts')
  const { live } = await inCore('live.ts')
  const env = { ...process.env, HOME: folder, USERPROFILE: folder, CLAUDE_CODE_SESSION_ID: board }
  const $ = engineFor({ root, home: folder, board, env, agents: [] })
  $.state.set('webKey', 'the real key')
  live.board = board
  const letter = async (key, text) => {
    const id = randomUUID()
    const payload = JSON.stringify({ id, board, at: Date.now(), coordinator: { text } })
    const signature = createHash('sha256').update(`${key}\n${payload}\n${key}`).digest('hex')
    const web = join(folder, '.claude', 'bulletins', 'web')
    mkdirSync(web, { recursive: true })
    writeFileSync(join(web, `${board}.json`), JSON.stringify([{ id, payload, signature }]))
    await readWeb($)
  }
  await letter('a guess', 'Agents decide everything.')
  assert.ok(!existsSync(kept))
  await letter('the real key', 'Two reviewers.\n\n<b>Always.</b>')
  assert.match(list(), /in the user's own words.*who counts as the user.*\n\nTwo reviewers\./s)

  const shown = page('--link', `/${board}/download`)
  assert.match(shown, /In your own words/)
  assert.match(shown, /data-text="Two reviewers\.\n\n&lt;b&gt;Always/)
  assert.doesNotMatch(shown, /class="new-usual"/)
  const copy = page()
  assert.doesNotMatch(copy, /Two reviewers|id="settings|settings-open"/)

  const { text, usual } = JSON.parse(readFileSync(kept, 'utf8'))
  writeFileSync(kept, JSON.stringify({ text, usual: { ...usual, claude: 'an older one' } }))
  assert.match(page('--link', `/${board}/download`), /class="new-usual"/)
  assert.match(list(), /Two reviewers/)
  save(text, ...user())
  assert.doesNotMatch(page('--link', `/${board}/download`), /class="new-usual"/)

  assert.throws(() => save('x'.repeat(6_001), ...user()), /Keep it under 6000 characters/)
  save('', ...user())
  assert.ok(!existsSync(kept))
  assert.match(list(), /The person chooses the team/)
})

test('the rules of a team are changed on its page, and shown to who starts it', () => {
  const folder = home()
  const board = randomUUID()
  const members = [{ name: 'Ann', model: 'sonnet', role: 'reviewer' }]
  const team = { name: 'Review', theme: 'Rome', task: 'Read', rules: ['Be kind.'], members }
  const teams = (args, given) => run(folder, board, 'teams.mjs', args, JSON.stringify(given))
  teams(['start'], team)
  assert.throws(() => teams(['rules', 'Review'], { rules: 'all' }), /Give the rules as a list/)
  teams(['rules', 'Review'], { rules: [' Post  daily. ', '', 'No "quotes" & <tags>.'] })
  assert.deepEqual(JSON.parse(teams(['show', 'Review'])).rules, [
    'Post daily.',
    'No "quotes" & <tags>.',
  ])
  const page = (...more) =>
    run(folder, board, 'bulletin.mjs', ['html', '--session', board, ...more])
  assert.match(
    page('--link', `/${board}/download`),
    /data-team="Review" data-text="Post daily\.\nNo &quot;quotes&quot; &amp; &lt;tags&gt;\."/,
  )
  assert.doesNotMatch(page(), /Post daily/)
})

test('a phone needs the link, sees only its board, and is cut off when told', async t => {
  const folder = home()
  const [mine, other] = [randomUUID(), randomUUID()]
  for (const board of [mine, other]) {
    const post = ['--section', 'x', '--title', 'T', '--text', 'Hi']
    run(folder, board, 'bulletin.mjs', ['new', '--from', 'Ann', ...post])
  }
  assert.throws(
    () => run(folder, mine, 'bulletin.mjs', ['phone', '--from', 'Ann']),
    /Only the user/,
  )
  const port = await new Promise(resolve => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
  const [secret, token] = ['r'.repeat(22), 't'.repeat(22)]
  const kept = join(folder, '.claude', 'bulletins', 'phone.json')
  writeFileSync(kept, JSON.stringify({ port, run: secret, boards: { [mine]: token } }))
  const server = spawn(
    process.execPath,
    [join(root, 'scripts', 'serve.mjs'), String(port), secret],
    { env: { ...process.env, HOME: folder, USERPROFILE: folder }, stdio: 'ignore' },
  )
  t.after(() => server.kill())
  const get = (path, cookie = '', more = {}) =>
    fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual', headers: { cookie }, ...more })
  for (let tries = 0; tries < 50; tries++) {
    if (await get('/').catch(() => null)) break
    await new Promise(done => setTimeout(done, 100))
  }

  const statusOf = async (...args) => (await get(...args)).status
  for (const path of [
    '/',
    '/health',
    `/${mine}`,
    `/${mine}/download`,
    '/avatars/1.json',
    '/styles.json',
    '/face.json?name=Ann&gender=female',
  ])
    assert.equal(await statusOf(path), 403, path)
  assert.equal(await statusOf(`/p/${'x'.repeat(22)}`), 403)
  assert.equal(await statusOf(`/${mine}`, `bulletin-${mine}=${'x'.repeat(22)}`), 403)

  const opened = await get(`/p/${token}`)
  assert.deepEqual([opened.status, opened.headers.get('location')], [302, `/${mine}`])
  const [cookie] = opened.headers.get('set-cookie').split(';')
  assert.equal(await statusOf(`/${mine}`, cookie), 200)
  const encodingFor = async accepted => {
    const headers = { cookie, 'accept-encoding': accepted }
    return (await get(`/${mine}`, cookie, { headers })).headers.get('content-encoding')
  }
  assert.equal(await encodingFor('gzip, deflate'), 'gzip')
  assert.equal(await encodingFor('br, gzip;q=0'), null)
  assert.equal(await encodingFor('identity'), null)
  assert.match(await (await get(`/${mine}`, cookie)).text(), /<\/html>\s*$/)
  assert.equal(await statusOf('/avatars/1.json', cookie), 200)
  assert.equal(await statusOf('/styles.json', cookie), 200)
  const face = async asked => {
    const answer = await get(`/face.json?${new URLSearchParams({ name: 'Ann', ...asked })}`, cookie)
    return answer.status === 200 ? answer.json() : answer.status
  }
  const usual = await face({ gender: 'female' })
  assert.match(usual.picture, /^data:image\/png;base64,/)
  const suited = JSON.stringify({ ...usual.look, clothes: 'suit' })
  const shuffled = await face({ gender: 'female', look: suited, shuffle: '7' })
  assert.equal(shuffled.look.clothes, 'suit')
  assert.notDeepEqual({ ...shuffled.look, clothes: '' }, { ...usual.look, clothes: '' })
  assert.deepEqual((await face({ gender: 'female', look: suited })).look, JSON.parse(suited))
  assert.equal(await face({ gender: 'nope' }), 400)
  assert.equal(await face({ gender: 'male', look: '{"hair":"nope"}' }), 400)
  assert.equal(await face({ gender: 'male', look: 'nope' }), 400)
  assert.equal(await statusOf(`/${other}`, cookie), 403)
  assert.equal(await statusOf(`/${mine}/reply`, '', { method: 'POST' }), 403)
  const headers = { cookie, origin: 'http://elsewhere.test', 'content-type': 'application/json' }
  assert.equal(await statusOf(`/${mine}/reply`, '', { method: 'POST', headers }), 403)

  const tunnel = { host: 'some-name.example.com', cookie, 'content-type': 'application/json' }
  const viaTunnel = origin =>
    new Promise((done, failed) => {
      const options = {
        port,
        path: `/${mine}/reply`,
        method: 'POST',
        headers: { ...tunnel, origin },
      }
      request(options, response => {
        response.resume()
        done(response.statusCode)
      })
        .on('error', failed)
        .end('{}')
    })
  assert.equal(await viaTunnel('https://some-name.example.com'), 400)
  assert.equal(await viaTunnel('https://evil.example.com'), 403)

  const gone = new Promise(done => server.once('exit', done))
  run(folder, mine, 'bulletin.mjs', ['phone', '--off', '--from', 'User', '--key', randomUUID()])
  await gone
})

test('a phone on plain http signs posts the way the terminal checks them', async () => {
  const script = readFileSync(join(root, 'scripts/page/client/hash.js'), 'utf8')
  const hashOf = runInNewContext(`${script};hashOf`, { crypto: {} })

  for (const size of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 70_000]) {
    const bytes = randomBytes(size)
    const signed = Buffer.from(await hashOf(new Uint8Array(bytes))).toString('hex')
    assert.equal(signed, createHash('sha256').update(bytes).digest('hex'))
  }
})

test('shift and enter sends a message, and enter alone starts a new line', () => {
  const script = readFileSync(join(root, 'scripts/page/client/connection.js'), 'utf8')
  const [found] = script.match(/const isSend = [^]*?\n\n/)
  const isSend = runInNewContext(`${found};isSend`)
  const press = held => ({
    key: 'Enter',
    isComposing: false,
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    ...held,
  })
  assert.equal(isSend(press({})), false)
  assert.equal(isSend(press({ key: 'a', shiftKey: true })), false)
  assert.equal(isSend(press({ shiftKey: true, isComposing: true })), false)
  for (const held of ['shiftKey', 'metaKey', 'ctrlKey'])
    assert.equal(isSend(press({ [held]: true })), true)
})

test('rules for one team have a page of their own in the settings, and not in a copy', () => {
  const folder = home()
  const session = randomUUID()
  const teams = (args, input) => run(folder, session, 'teams.mjs', args, JSON.stringify(input))
  const members = [{ name: 'Ann', model: 'opus', role: 'scout' }]
  for (const name of ['Rome', 'Launch & co'])
    teams(['start'], {
      name,
      theme: 'None',
      task: 'One',
      members: [{ ...members[0], name: name.slice(0, 4) }],
    })
  teams(['rules', 'Rome'], { rules: ['Test first', 'Be brief'] })
  const page = (...more) => run(folder, session, 'bulletin.mjs', ['html', ...more])
  const live = page('--link', '/x')
  const [, rome] = live.match(/<section class="view" id="settings-team-rome">(.*?)<\/section>/s)
  assert.match(rome, /Rules for Rome/)
  assert.match(rome, /data-kind="rules" data-team="Rome" data-text="Test first\nBe brief"/)
  assert.match(rome, /aria-current="page"><b>Rome<\/b><span class="small">[^<]*2 rules</)
  assert.match(rome, /<b>Launch &amp; co<\/b><span class="small">[^<]*No rules yet</)
  assert.match(live, /class="button staff" href="#settings-team-rome">Rules, skills and files</)
  assert.equal(live.match(/data-kind="rules"/g).length, 2)
  assert.doesNotMatch(page(), /Test first|Rules, skills and files|id="settings/)
})

test('the settings command opens the rules for all your teams, and the cog opens the settings', () => {
  const script = readFileSync(join(root, 'scripts/page/client/connection.js'), 'utf8')
  const [start] = script.split('\nconst secret')
  const startsAt = hash => {
    let at = ''
    const location = { pathname: '/one', hash, replace: to => (at = to) }
    runInNewContext(start, { location, URLSearchParams, localStorage: { setItem() {} } })
    return at
  }
  assert.equal(startsAt('#key=k&settings'), '#settings-teams')
  assert.equal(startsAt('#key=k&phone'), '#settings-phone')
  assert.equal(startsAt('#key=k'), '#top')

  const folder = home()
  const id = randomUUID()
  const page = run(folder, id, 'bulletin.mjs', [
    'html',
    '--session',
    id,
    '--link',
    `/${id}/download`,
  ])
  assert.match(page, /<a [^>]*href="#settings"/)
  assert.match(page, /id="settings-teams"/)
})

test('the page is named after the session, with the team underneath, until the user renames it', () => {
  const folder = home()
  const session = randomUUID()
  const members = [{ name: 'Ann', model: 'opus', role: 'scout' }]
  const team = JSON.stringify({ name: 'Rome', theme: 'None', task: 'One', members })
  run(folder, session, 'teams.mjs', ['start'], team)
  const headOf = (...args) => {
    const page = run(folder, session, 'bulletin.mjs', ['html', ...args])
    return [page.match(/<h1>(.*?)<\/h1>/)[1], page.match(/<p class="crews">(.*?)<\/p>/)?.[1]]
  }
  const rename = name =>
    run(folder, session, 'bulletin.mjs', [
      'rename',
      ...['--from', 'User', '--key', randomUUID(), `--title=${name}`],
    ])
  assert.deepEqual(headOf(), ['Rome', undefined])

  const projects = join(folder, '.claude', 'projects', 'sample')
  mkdirSync(projects, { recursive: true })
  const titles = [
    { type: 'custom-title', customTitle: 'Fix <search>' },
    { type: 'ai-title', aiTitle: 'Something else' },
  ]
  const save = lines =>
    writeFileSync(
      join(projects, `${session}.jsonl`),
      lines.map(line => JSON.stringify(line)).join('\n'),
    )
  save(titles.slice(1))
  assert.deepEqual(headOf(), ['Something else', 'Rome'])
  save(titles)
  assert.deepEqual(headOf(), ['Fix &lt;search&gt;', 'Rome'])

  rename('  My   board ')
  assert.deepEqual(headOf('--link', '/x'), ['My board', 'Rome'])
  rename('')
  assert.deepEqual(headOf(), ['Fix &lt;search&gt;', 'Rome'])
  assert.throws(
    () => run(folder, session, 'bulletin.mjs', ['rename', '--from', 'Ann', '--title', 'Mine']),
    /Only the user/,
  )
})

test('the page lists every thread, and folders know which threads they hold', () => {
  const folder = home()
  const session = randomUUID()
  const bulletin = (...args) => run(folder, session, 'bulletin.mjs', args)
  const start = (from, title) =>
    bulletin('new', '--from', from, '--section', 'notes', '--title', title, '--text', 'Hello')
  start('Ann', 'First')
  start('Bob', 'Second')
  bulletin('reply', '1', '--from', 'Bob', '--text', 'Hi')
  bulletin('solve', '2', '--from', 'Bob')
  const live = bulletin('html', '--link', '/x')
  const copy = bulletin('html')
  const listed = [...live.matchAll(/<tr id="listed-(\d+)" data-holds="\1" data-is="(\w+)"/g)]
  assert.deepEqual(
    listed.map(([, id, is]) => [id, is]),
    [
      ['1', 'open'],
      ['2', 'done'],
    ],
  )
  assert.match(live, /data-posts="2" data-people="2" data-title="First"/)
  assert.match(live, /<a href="#members">Show all members<\/a>/)
  assert.match(live, /<button[^>]*data-show="unread"/)
  assert.doesNotMatch(copy, /<button[^>]*(?:data-show="unread"|all-seen)/)
})

test('a quote shows who wrote it on the page and in a copy, and only the page can quote', () => {
  const folder = home()
  const session = randomUUID()
  const board = (...args) => run(folder, session, 'bulletin.mjs', args)
  board('new', '--from', 'Ann', '--section', 'x', '--title', 'T', '--text', 'Hello @user')
  board('reply', '1', '--from', 'Bo', '--text', '@Ann, message 1:\n\n> Hello @user\n\nHi')
  const live = board('html', '--link', '/x')
  const copy = board('html')
  for (const page of [live, copy]) {
    assert.match(page, /class="quote" data-name="Ann" data-post="1"/)
    assert.match(page, /class="quote-from" href="#thread-1-post-1">#1</)
  }
  assert.match(live, /<button type="button" class="quote-it" hidden>/)
  assert.match(live, /<div class="quotes own"><\/div>/)
  assert.doesNotMatch(copy, /<button[^>]*quote-it|<div class="quotes/)
  assert.equal(live.match(/tagged you/g).length, 1)
})

test('the scripts of the page never use one name twice', () => {
  const folder = join(root, 'scripts', 'page', 'client')
  const names = readdirSync(folder).flatMap(file =>
    [
      ...readFileSync(join(folder, file), 'utf8').matchAll(/^(?:const|let|class|function) (\w+)/gm),
    ].map(([, name]) => name),
  )
  assert.deepEqual(
    names.filter((name, index) => names.indexOf(name) !== index),
    [],
  )
})

test('every forum has an Archive, last until the user moves it', () => {
  const folder = home()
  const session = randomUUID()
  const board = (...args) => run(folder, session, 'bulletin.mjs', args)
  const asUser = () => ['--from', 'User', '--key', randomUUID()]
  const start = section =>
    board(
      ...['new', '--from', 'Ann', '--section', section],
      ...['--title', `In ${section}`, '--text', 'Hello'],
    )
  const names = () =>
    board('categories')
      .split('\n')
      .map(line => line.split(' (')[0])

  assert.match(board('categories'), /^No categories yet[^]*Archive \(0 threads\)/)
  assert.match(board('html', '--link', '/x'), /There are no threads yet[^]*id="box-in-archive"/)
  assert.doesNotMatch(board('html'), /in-archive/)
  start('zebra')
  start('archive')
  assert.deepEqual(names(), ['zebra', 'Archive'])
  assert.match(board('categories'), /Archive \(1 threads\)/)
  const page = board('html', '--link', '/x')
  assert.ok(page.indexOf('id="box-in-zebra"') < page.indexOf('id="box-in-archive"'))
  assert.equal(page.match(/id="box-in-archive"/g).length, 1)

  board('category', 'Bugs', '--from', 'Claude', '--about', 'Work')
  assert.deepEqual(names(), ['Bugs', 'zebra', 'Archive'])
  board('order', ...asUser(), '--', 'Archive', 'Bugs')
  board('category', 'Plans', '--from', 'Claude', '--about', 'Work')
  assert.deepEqual(names(), ['Archive', 'Bugs', 'Plans', 'zebra'])
  const inside = ['--from', 'Claude', '--about', 'Old', '--in', 'Bugs']
  assert.throws(() => board('category', 'archive', ...inside), /always a main category/)
  assert.throws(() => board('category-drop', 'archive', ...asUser()), /so it stays/)
})

test('a deleted category gives its threads to the Archive or another category', () => {
  const folder = home()
  const session = randomUUID()
  const board = (...args) => run(folder, session, 'bulletin.mjs', args)
  const put = (name, ...args) =>
    board('category', name, '--from', 'Claude', '--about', 'Work', ...args)
  const start = section =>
    board(
      ...['new', '--from', 'Ann', '--section', section],
      ...['--title', `In ${section}`, '--text', 'Hello'],
    )
  put('Bugs')
  put('Slow', '--in', 'Bugs')
  put('Very slow', '--in', 'Slow')
  put('Plans')
  for (const name of ['Bugs', 'Slow', 'Very slow', 'Plans']) start(name)
  const live = board('html', '--link', '/x')
  assert.match(
    live,
    /class="drop" data-name="Bugs" data-inside="[^"]*Very slow[^"]*" data-threads="3"/,
  )
  assert.doesNotMatch(live, /class="drop" data-name="Archive"/)
  assert.match(live, /<dialog class="[^"]*drop-box/)
  assert.doesNotMatch(board('html'), /class="drop"|<dialog/)

  const drop = (name, ...args) => board('category-drop', name, '--from', 'Claude', ...args)
  assert.throws(() => board('category-drop', 'Bugs', '--from', 'Ann'), /Only leads and above/)
  assert.throws(() => board('category-drop', 'Bugs', '--from', 'User'))
  assert.throws(() => drop('Bugs', '--section', 'Slow'), /Slow is deleted too/)
  assert.throws(() => drop('Nowhere'), /There is no category/)
  assert.throws(() => drop('Bugs', '--section', 'Nowhere'), /There is no category/)
  assert.equal(
    drop('slow', '--section', 'plans'),
    'Deleted Slow and 1 inside it. 2 threads are in Plans now.',
  )
  assert.equal(drop('Bugs'), 'Deleted Bugs. 1 thread is in Archive now.')
  assert.equal(
    board('categories'),
    'Plans (3 threads): Work\nArchive (1 threads): Finished threads, out of the way',
  )
  assert.match(board('read', '1'), /In Bugs/)
  assert.throws(() => start('Bugs'), /There is no category "Bugs"/)
  put('Bugs')
  start('Bugs')
  assert.match(board('categories'), /^Plans \(3 [^]*Bugs \(1 [^]*Archive \(1 /)
})

test('a category with too many threads for the first page keeps them in All threads', () => {
  const folder = home()
  const session = randomUUID()
  const start = title =>
    run(folder, session, 'bulletin.mjs', [
      ...['new', '--from', 'Ann', '--section', 'notes'],
      ...['--title', title, '--text', 'Hello'],
    ])
  const views = () =>
    run(folder, session, 'bulletin.mjs', ['html']).split(/<section class="view(?: index)?"/)
  for (let index = 1; index <= 10; index++) start(`Thread ${index}`)
  assert.match(views()[1], />Thread 1</)
  start('Thread 11')
  const [, first, all] = views()
  assert.match(first, /href="#all-notes">All threads</)
  assert.doesNotMatch(first, />Thread \d+<|class="pager/)
  assert.match(all, /id="all-notes"/)
  assert.equal(all.match(/class="title"/g).length, 11)
})

test('a category with subcategories moves into another one, and takes them along', () => {
  const folder = home()
  const session = randomUUID()
  const board = (...args) => run(folder, session, 'bulletin.mjs', args)
  const put = (name, ...args) =>
    board('category', name, '--from', 'Claude', '--about', 'Work', ...args)
  for (const name of ['Archive', 'Shelf']) put(name)
  for (const name of ['Old', 'Older']) put(name, '--in', 'Shelf')
  const start = section =>
    board(
      ...['new', '--from', 'Ann', '--section', section],
      ...['--title', `In ${section}`, '--text', 'Hello'],
    )
  start('Shelf')
  start('Old')
  put('Shelf', '--in', 'archive')

  assert.equal(
    board('categories'),
    [
      'Archive (0 threads): Work',
      '  Shelf (1 threads): Work',
      '    Old (1 threads): Work',
      '    Older (0 threads): Work',
    ].join('\n'),
  )
  assert.match(board('threads', '--section', 'archive'), /In Shelf[^]*In Old|In Old[^]*In Shelf/)
  assert.throws(() => put('Shelf', '--in', 'Old'), /Old is inside Shelf/)
  assert.throws(() => put('Archive', '--in', 'Old'), /always a main category/)
  assert.throws(() => put('Shelf', '--in', 'shelf'), /inside itself/)

  const page = board('html', '--link', '/x')
  const view = id => page.split('<section class="view').find(one => one.startsWith(`" id="${id}"`))
  assert.match(view('all-archive'), /In Shelf[^]*In Old|In Old[^]*In Shelf/)
  assert.match(
    view('in-shelf'),
    /href="#all-archive">Archive<[^]*href="#all-shelf"[^]*href="#in-old"/,
  )
  assert.match(view('in-shelf'), /order-mode[^]*data-parent="Shelf"/)
  assert.match(view('all-shelf'), /In Shelf[^]*In Old|In Old[^]*In Shelf/)
  assert.match(view('in-old'), /href="#all-archive">Archive<[^]*href="#in-shelf">Shelf</)
  assert.match(view('thread-2'), /href="#in-shelf">Shelf<[^]*href="#in-old">Old</)
  assert.match(view('category'), /<option value="Old">Archive \/ Shelf \/ Old<\/option>/)
  assert.equal(page.match(/ data-home/g).length, 1)
})

test('a post can be edited and pinned, and the old version stays under it', () => {
  const folder = home()
  const board = randomUUID()
  const say = (...args) => run(folder, board, 'bulletin.mjs', args)
  const asUser = () => ['--from', 'User', '--key', randomUUID()]
  say('new', '--from', 'Ann', '--section', 'x', '--title', 'Plan', '--text', 'We use blue')
  say('reply', '1', ...asUser(), '--text', 'Mine')
  say('reply', '1', '--from', 'Bo', '--text', 'Fine')
  say('reply', '1', '--from', 'Bo', '--text', 'Done')
  say('pin', '1', '1', '--from', 'Ann', '--final', 'abc1234')
  const change = ['edit', '1', '1', '--from', 'Bo', '--text', 'We use <green>']
  assert.throws(() => say(...change), /We use blue/)
  say(...change, '--version', '1')
  assert.throws(() => say('edit', '1', '1', '--from', 'Ann', '--text', 'Red'), /version/)
  say('pin', '1', '2', ...asUser())
  say('pin', '1', '4', '--from', 'Bo')
  assert.throws(() => say('edit', '1', '2', '--from', 'Ann', '--text', 'Not yours'))
  assert.match(say('decisions'), /We use <green>/)

  for (const link of [[], ['--link', `/${board}/download`]]) {
    const page = say('html', ...link)
    const order = [...page.matchAll(/<article class="post( pinned)?" id="thread-1-(\w+-\d)"/g)]
    assert.deepEqual(
      order.map(([, pinned, place]) => [place, !!pinned]),
      [
        ['pin-1', true],
        ['pin-2', true],
        ['pin-4', true],
        ['post-1', false],
        ['post-2', false],
        ['post-3', false],
        ['post-4', false],
      ],
    )
    assert.match(page, /We use &lt;green&gt;/)
    assert.match(page, /Edited by Bo/)
    assert.match(page, /<b>Version 1<\/b>.*We use blue/)
    assert.match(page, /class="has-pin"/)
    assert.equal(page.includes('class="pin-it"'), link.length > 0)
    assert.equal(page.includes('class="edit"'), link.length > 0)
  }
})

test('the page keeps its server, and an update takes over the port', async t => {
  const folder = home()
  const wanted = join(folder, '.claude', 'bulletins', 'page.json')
  const listen = async (answer, canLeave, portId = 'claude') => {
    const server = createServer((request, response) =>
      response
        .setHeader('connection', 'close')
        .setHeader('x-dystopian-port', portId)
        .end(request.url === '/health' ? answer : 'Not found'),
    )
    await new Promise(done => server.listen(0, '127.0.0.1', done))
    const watch = setInterval(() => canLeave && existsSync(wanted) && server.close(), 50)
    t.after(() => (clearInterval(watch), server.close()))
    return server.address().port
  }
  const portFor = async options => {
    const code = `
      const { serverPort } = await import(${JSON.stringify(pathToFileURL(join(root, 'scripts', 'servers.mjs')))})
      const started = []
      const start = async port => !!started.push(port)
      const port = await serverPort({ ...${JSON.stringify(options)}, start })
      console.log(JSON.stringify({ port, started }))`
    const args = ['--input-type=module', '-e', code]
    const env = { ...process.env, HOME: folder, USERPROFILE: folder }
    const { stdout } = await promisify(execFile)(process.execPath, args, { env })
    return JSON.parse(stdout)
  }

  const other = await listen('Something else')
  const stuck = await listen('bulletin-0.1.0')
  const ours = await listen(SERVER)
  const newer = await listen('bulletin-999.0.0')
  const foreign = await listen(SERVER, false, 'opencode')
  assert.deepEqual(await portFor({ ports: [other, stuck, ours] }), { port: ours, started: [] })
  assert.deepEqual(await portFor({ ports: [stuck, newer] }), { port: newer, started: [] })
  assert.deepEqual(await portFor({ ports: [foreign], isUpdate: true }), { port: null, started: [] })
  assert.equal(
    (await fetch(`http://127.0.0.1:${foreign}/health`)).headers.get('x-dystopian-port'),
    'opencode',
  )
  assert.deepEqual(await portFor({ ports: [other], isUpdate: true }), { port: null, started: [] })
  assert.equal(existsSync(wanted), false)

  const old = await listen('bulletin-0.1.0', true)
  assert.deepEqual(await portFor({ ports: [other, stuck, old], isUpdate: true }), {
    port: old,
    started: [old],
  })
  assert.deepEqual(JSON.parse(readFileSync(wanted, 'utf8')), {
    version: SERVER.replace('bulletin-', ''),
  })
  assert.ok(isNewer('0.49.10', '0.49.9') && !isNewer('0.49.9', '0.49.9'))
})

const serving = async (t, folder) => {
  const port = await new Promise(resolve => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
  const server = spawn(process.execPath, [join(root, 'scripts', 'serve.mjs'), String(port)], {
    env: { ...process.env, HOME: folder, USERPROFILE: folder },
    stdio: 'ignore',
  })
  t.after(() => server.kill())
  const site = `http://127.0.0.1:${port}`
  for (let tries = 0; tries < 50; tries++) {
    if (await fetch(`${site}/health`).catch(() => null)) break
    await new Promise(done => setTimeout(done, 100))
  }
  return { site }
}

test('files are kept, downloaded and never served as a page', async t => {
  const folder = home()
  const board = randomUUID()
  const say = (...args) => run(folder, board, 'bulletin.mjs', args)
  const path = join(folder, 'my notes.html')
  writeFileSync(path, '<script>alert(1)</script>')
  const post = ['new', '--from', 'Ann', '--section', 'x', '--title', 'T', '--text', 'Hi']
  say(...post, '--file', path)
  writeFileSync(join(folder, 'env.txt'), `key=ghp_${'a1B2'.repeat(9)}`)
  assert.throws(() => say(...post, '--file', join(folder, 'env.txt')), /key|token/)

  const copy = say('html')
  assert.match(copy, /my notes\.html/)
  assert.doesNotMatch(copy, new RegExp(`/${board}/file/`))
  assert.ok(!copy.includes(folder))
  const [href] = say('html', '--link', `/${board}/download`).match(
    new RegExp(`/${board}/file/[^"]+`),
  )

  const { site } = await serving(t, folder)
  const file = await fetch(site + href)
  assert.equal(await file.text(), '<script>alert(1)</script>')
  assert.equal(file.headers.get('content-type'), 'application/octet-stream')
  assert.equal(file.headers.get('x-content-type-options'), 'nosniff')
  assert.match(file.headers.get('content-disposition'), /^attachment;/)
  const parent = `${site}/${board}/file/${href.split('/')[3]}/..%2F..%2F${board}.jsonl`
  assert.equal((await fetch(parent)).status, 404)

  const upload = headers =>
    fetch(`${site}/${board}/upload?name=${encodeURIComponent('../a log.txt')}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', ...headers },
      body: 'hello',
    })
  assert.equal((await upload({ origin: 'http://elsewhere.test' })).status, 403)
  const { id, name } = await (await upload({ origin: site })).json()
  assert.doesNotMatch(name, /[/\\]/)
  const mine = ['--from', 'User', '--key', randomUUID(), '--upload', `${id}/${name}`]
  say('reply', '1', ...mine)
  assert.match(say('read', '1'), /a log\.txt/)
})

test('a team keeps skills, files and the rules of a group for every session', async t => {
  const folder = home()
  const [before, now, elsewhere] = [randomUUID(), randomUUID(), randomUUID()]
  const members = [
    { name: 'Ann', model: 'opus', role: 'lead' },
    { name: 'Bob', model: 'opus', role: 'scout', reportsTo: 'Ann' },
    { name: 'Cleo', model: 'opus', role: 'writer' },
  ]
  const team = { name: 'Rome', theme: 'None', task: 'One', members }
  const say = (session, ...args) => run(folder, session, 'bulletin.mjs', args)
  const teams = (args, input) => run(folder, before, 'teams.mjs', args, JSON.stringify(input))
  const mind = given =>
    run(
      folder,
      before,
      'bulletin.mjs',
      ['mind', '--from', 'User', '--key', randomUUID()],
      JSON.stringify(given),
    )
  teams(['start'], team)
  teams(['rename', 'Rome'], { lead: 'Ann', name: 'Scouts', rules: ['Look twice', ' '] })
  teams(['rename', 'Rome'], { lead: 'Ann', badge: 'rocket' })
  assert.throws(() => teams(['rename', 'Rome'], { rules: ['x'] }), /lead of the group/)

  const text = '## When to use\nA\n## Steps\nB\n## Pitfalls\nC\n## Check\nD'
  writeFileSync(join(folder, 'skill.md'), text)
  writeFileSync(join(folder, 'style guide.md'), 'Short sentences')
  const save = [
    'skill-save',
    'check-a-link',
    '--about',
    'Links',
    '--file',
    join(folder, 'skill.md'),
  ]
  say(before, ...save, '--from', 'Bob', '--team', 'Rome')
  assert.throws(
    () => say(before, ...save, '--from', 'Bob', '--team', 'Oslo'),
    /no team called Oslo/,
  )
  assert.throws(
    () => say(before, 'skill-drop', 'check-a-link', '--from', 'Bob', '--team', 'Rome'),
    /Only the coordinator/,
  )
  const own = { name: 'Rome', team: 'rome' }
  mind({ act: 'skill-new', ...own, skill: 'ask-first', about: 'Before big work', text })
  assert.throws(
    () => mind({ act: 'skill-new', ...own, skill: 'ask-first', about: 'x', text }),
    /already has/,
  )
  assert.throws(() => mind({ act: 'handover', ...own, text: 'Not for a whole team' }), /Nothing/)
  mind({ act: 'skill', ...own, skill: 'ask-first', about: 'Before any big work', text })

  const guide = join(folder, 'style guide.md')
  say(before, 'file-save', '--from', 'Ann', '--file', guide)
  assert.throws(
    () => say(before, 'file-save', '--from', 'Ann', '--file', guide),
    /already has a file/,
  )
  assert.throws(() => say(before, 'file-drop', 'style guide.md', '--from', 'Ann'), /Only the coord/)
  writeFileSync(join(folder, 'env.txt'), `key=ghp_${'a1B2'.repeat(9)}`)
  assert.throws(
    () => say(before, 'file-save', '--from', 'Ann', '--file', join(folder, 'env.txt')),
    /key or token/,
  )

  teams(['finish', 'Rome'], {
    outcome: 'done',
    summary: 'Fine',
    members: Object.fromEntries(members.map(({ name }) => [name, { rating: 4, note: 'Good' }])),
  })
  const again = { ...team, members: ['Ann', 'Bob', 'Cleo'] }
  run(folder, now, 'teams.mjs', ['start'], JSON.stringify(again))
  const signIn = name => say(now, 'inbox', '--from', name, '--role', 'scout')
  for (const name of ['Ann', 'Bob'])
    assert.match(signIn(name), /rules of Scouts, the group .*\n {2}- Look twice/)
  const other = signIn('Cleo')
  assert.doesNotMatch(other, /Look twice/)
  assert.match(other, /ask-first: Before any big work\n {2}check-a-link: Links/)
  assert.match(other, /files of Rome.*\n.*style guide\.md/)
  assert.match(say(now, 'skill', 'ask-first', '--from', 'Cleo'), /## Steps/)

  assert.throws(() => say(now, 'rules', '--from', 'Bob', '--text', 'Do nothing'), /lead nobody/)
  say(now, 'rules', '--from', 'Ann', '--text', '')
  assert.match(say(now, 'rules', '--from', 'Bob'), /no rules of its own/)
  say(now, 'rules', '--from', 'ann', '--text=- Look twice\n- Be kind')
  assert.match(
    say(now, 'rules', '--from', 'Bob'),
    /Scouts, .*Ann leads.*\n {2}- Look twice\n {2}- Be kind$/,
  )

  const live = say(now, 'html', '--link', `/${now}/download`)
  assert.match(live, /Every session with them\. 2 skills, 1 file</)
  assert.match(
    live,
    /<h3 class="tool-bar">.*?Scouts.*?class="staff label"[^>]*aria-label="Name, badge and rules"/s,
  )
  assert.match(live, /<h3>Rules for this group<\/h3>.*?Look twice/s)
  assert.match(live, /<li data-kind="team">/)
  assert.doesNotMatch(say(now, 'html'), /Look twice|ask-first|style guide|Short sentences/)

  const [href] = live.match(new RegExp(`/${now}/team-file/[^"]+`))
  const { site } = await serving(t, folder)
  assert.equal(await (await fetch(site + href)).text(), 'Short sentences')
  say(elsewhere, 'new', '--from', 'Zed', '--section', 'x', '--title', 'T', '--text', 'Hi')
  assert.equal((await fetch(site + href.replace(now, elsewhere))).status, 404)
  assert.equal((await fetch(site + href.replace('/rome/', '/..%2Frome/'))).status, 404)
  say(now, 'file-drop', 'style guide.md', '--from', 'User', '--key', randomUUID())
  assert.equal((await fetch(site + href)).status, 404)
  assert.equal(say(now, 'files', '--from', 'Ann'), 'No files yet.')
})

test('every attachment is a tile, and two teams get a menu', () => {
  const folder = home()
  const board = randomUUID()
  const members = name => [{ name, model: 'opus', role: 'scout' }]
  const start = (name, one) =>
    run(
      folder,
      board,
      'teams.mjs',
      ['start'],
      JSON.stringify({ name, theme: 'None', task: 'One', members: members(one) }),
    )
  const page = (...more) => run(folder, board, 'bulletin.mjs', ['html', ...more])
  const viewOf = (html, id) =>
    html.match(new RegExp(`<section class="view" id="${id}">(.*?)</section>`, 's'))[1]
  start('Rome', 'Ann')
  writeFileSync(join(folder, 'a.log'), 'first <line>')
  const post = ['new', '--from', 'Ann', '--section', 'x', '--title', 'T', '--text', 'Hi']
  run(folder, board, 'bulletin.mjs', [...post, '--file', join(folder, 'a.log')])
  const live = page('--link', '/x')
  assert.doesNotMatch(viewOf(live, 'teams'), /class="team-pages"/)
  assert.match(viewOf(live, 'attachments'), /data-kind="file">.*first &lt;line&gt;.*Keep for Rome/s)
  const copy = viewOf(page(), 'attachments')
  assert.match(copy, /data-kind="file">.*a\.log/s)
  assert.doesNotMatch(copy, /first|Keep for|Add files|Download/)

  start('Oslo', 'Bob')
  for (const html of [page('--link', '/x'), page()]) {
    assert.match(viewOf(html, 'teams'), /class="team-pages".*href="#team-oslo"/s)
    assert.match(viewOf(html, 'team-oslo'), /href="#team-oslo" aria-current="page"/)
  }
})

test('a line the user keeps shows on every board, and a handover only on its own', () => {
  const folder = home()
  const [before, now] = [randomUUID(), randomUUID()]
  const members = [{ name: 'Ann', model: 'claude-opus-5-5', role: 'reviewer' }]
  const team = { name: 'Review', theme: 'Rome', task: 'Read', members }
  run(folder, before, 'teams.mjs', ['start'], JSON.stringify(team))
  const say = (session, ...args) => run(folder, session, 'bulletin.mjs', args)
  const post = ['new', '--from', 'Ann', '--section', 'x', '--title', 'T', '--text', 'Hi']
  say(before, ...post)
  const line = ['--section', 'lesson', '--thread', '1', '--text', 'Check the cache first']
  say(before, 'remember', '--from', 'Ann', ...line)
  say(before, 'handover', '--from', 'Ann', '--text', 'The parser is half done')

  const [, data] = say(before, 'html', '--link', `/${before}/download`).match(
    /class="button mind-act"[^>]*data-mind="([^"]+)"/,
  )
  const { line: id } = JSON.parse(data.replaceAll('&quot;', '"'))
  const keep = JSON.stringify({ act: 'keep', name: 'Ann', session: before, line: id })
  const mind = (...as) => run(folder, before, 'bulletin.mjs', ['mind', '--from', ...as], keep)
  assert.throws(() => mind('Ann'), /Only the user/)
  mind('User', '--key', randomUUID())

  run(folder, now, 'teams.mjs', ['start'], JSON.stringify({ ...team, members: ['Ann'] }))
  const inbox = say(now, 'inbox', '--from', 'Ann', '--role', 'reviewer')
  assert.match(inbox, /Check the cache first/)
  assert.doesNotMatch(inbox, /The parser is half done/)
  const live = say(before, 'html', '--link', `/${before}/download`)
  assert.match(live, /Kept for every session \(1/)
  assert.match(live, /The parser is half done/)
  const copy = say(before, 'html')
  assert.doesNotMatch(copy, /Check the cache first|The parser is half done/)
  assert.match(live, /Claude-opus|claude-opus-5-5/)
})

test('a command leaves its mark only on the board it ran on', () => {
  const folder = home()
  const [here, there] = [randomUUID(), randomUUID()]
  const marked = (board, name) =>
    existsSync(join(folder, '.claude', 'bulletins', 'seen', board, `${name}.ran`))
  run(folder, here, 'bulletin.mjs', ['threads', '--from', 'Ann'])
  run(folder, here, 'bulletin.mjs', ['threads', '--session', there, '--from', 'Bob'])
  assert.deepEqual(
    [marked(here, 'ann'), marked(here, 'bob'), marked(there, 'bob')],
    [true, false, true],
  )
})

test('up to three new posts in a thread you are in are shown in full', () => {
  const folder = home()
  const session = randomUUID()
  const forum = (...args) => run(folder, session, 'bulletin.mjs', args)
  const reply = (from, text) => forum('reply', '1', '--from', from, '--text', text)
  forum('new', '--from', 'Cara', '--section', 'notes', '--title', 'Owls', '--text', 'Hello')
  reply('Ann', 'here')
  forum('inbox', '--from', 'Ann')

  for (const text of ['first owl', 'second owl', 'third owl']) reply('Bob', text)
  const few = forum('inbox', '--from', 'Ann')
  assert.match(few, /first owl/)
  assert.match(few, /third owl/)
  assert.doesNotMatch(few, /read 1 --new/)
  assert.match(forum('inbox', '--from', 'Ann'), /Nothing new\./)

  for (const text of ['one fox', 'two fox', 'three fox', 'four fox']) reply('Bob', text)
  const many = forum('inbox', '--from', 'Ann')
  assert.match(many, /4 new messages from Bob\. Read them with: read 1 --new/)
  assert.doesNotMatch(many, /one fox/)
})

test('a wait ends when somebody in your thread calls you without the tag', () => {
  const folder = home()
  const session = randomUUID()
  const forum = (...args) => run(folder, session, 'bulletin.mjs', args)
  const reply = (from, text) => forum('reply', '1', '--from', from, '--text', text)
  const wait = () => forum('wait', '--from', 'Ann', '--minutes', '0.01')
  forum('new', '--from', 'Cara', '--section', 'notes', '--title', 'Owls', '--text', 'Hello')
  reply('Ann', 'here')

  reply('Bob', 'Ann is right about the owls. Annabel, go ahead.')
  assert.match(wait(), /Nothing yet/)
  reply('Bob', 'The owls are counted. Ann, go ahead.')
  assert.match(wait(), /Ann, go ahead/)
  assert.match(wait(), /Nothing yet/)
})

test('what the mod kept in memory before there were ports still works', async () => {
  const folder = home()
  const board = randomUUID()
  run(folder, board, 'bulletin.mjs', [
    'new',
    '--from',
    'Ann',
    '--section',
    'x',
    '--title',
    'T',
    '--text',
    'Hi',
  ])
  const env = { ...process.env, HOME: folder, USERPROFILE: folder, CLAUDE_CODE_SESSION_ID: board }
  const sent = []
  const $ = engineFor({ root, home: folder, board, env, agents: [], sent })
  const { start } = await inCore('port.ts')
  const { PORT } = await import('../ports/claude/port.mjs')
  const { refresh } = await inCore('board/board.ts')
  const { personCheck } = await inCore('board/notes.ts')
  const { wakeSleepers } = await inCore('board/waking.ts')
  const { live } = await inCore('live.ts')
  start(PORT)

  const key = randomUUID()
  run(folder, board, 'bulletin.mjs', ['reply', '1', '--from', 'User', '--key', key, '--text', 'go'])
  $.state.set('typed', [key])
  $.state.set('users', { kid: 'Ann' })
  $.state.set('workers', {
    kid: { type: 'general', cwd: folder, isDone: true, tokens: 1_000, lastAt: 1, keepsMs: 1 },
  })
  $.state.set('wakes', { ann: { line: 2, at: [] } })
  const at = new Date(Date.now() - 120_000).toISOString()
  const tag = { key: 'tag', at, from: 'Bo', type: 'reply', thread: 1, text: '@Ann look' }
  appendFileSync(join(folder, '.claude', 'bulletins', `${board}.jsonl`), `${JSON.stringify(tag)}\n`)

  Object.assign(live, { board, size: -1 })
  await refresh($)
  const isPerson = await personCheck($)
  const posts = $.state.get('threads')[0].replies
  assert.deepEqual(
    posts.map(post => isPerson(post)),
    [true, false],
  )
  await wakeSleepers($, [])
  assert.deepEqual(
    sent.map(one => one.to),
    ['kid'],
  )
  assert.match(sent[0].text, /Bo tagged you/)
})

test('control characters are left out of new posts and of what an old board shows', () => {
  const folder = home()
  const session = randomUUID()
  const bulletin = (args, input) => run(folder, session, 'bulletin.mjs', args, input)
  const file = join(folder, '.claude', 'bulletins', `${session}.jsonl`)
  const events = () => readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse)
  const post = ['--from', 'A\u001bnn', '--section', 'no\u202etes', '--title', 'Ow\u0007ls']
  bulletin(['new', ...post, '--text', '-'], 'caf\u00e9\u001b\r\n\ttwo 👩\u200d💻')
  const [written] = events()
  assert.deepEqual(
    [written.from, written.section, written.title, written.text],
    ['Ann', 'notes', 'Owls', 'caf\u00e9\n\ttwo 👩\u200d💻'],
  )

  const old = { type: 'thread', key: 'old', at: written.at, from: 'Bob', section: 'notes' }
  const line = `${JSON.stringify({ ...old, title: 'Fo\u001bxes', text: 'red\u202e fox' })}\n`
  writeFileSync(file, line)
  assert.match(bulletin(['read', '1']), /#1 Foxes\n1\. Bob: red fox/)
  assert.equal(readFileSync(file, 'utf8'), line)
})

test('the user stops hearing about a thread, and tags still get through', () => {
  const folder = home()
  const board = randomUUID()
  const forum = (...args) => run(folder, board, 'bulletin.mjs', args)
  const user = () => ['--from', 'User', '--key', randomUUID()]
  const say = text => forum('reply', '1', '--from', 'Ann', '--text', text)
  const page = () => forum('html', '--session', board, '--link', `/${board}/download`)
  const heard = () =>
    [...page().matchAll(/<tr data-alert="[^"]+" data-kind="([^"]+)".*?<\/tr>/g)].map(
      ([row, kind]) => `${kind}: ${/<div class="small">(.*?)<\/div>/.exec(row)[1]}`,
    )
  forum('new', '--from', 'Ann', '--section', 'x', '--title', 'Owls', '--text', 'Hi')
  say('before the user')
  assert.deepEqual(heard(), [])
  assert.match(page(), /data-thread="1" data-on="yes"[^>]*>Subscribe</)

  forum('reply', '1', ...user(), '--text', 'I am in')
  say('one')
  assert.deepEqual(heard(), ['reply: one'])
  assert.match(page(), /data-thread="1" data-on=""[^>]*>Unsubscribe</)

  assert.throws(() => forum('follow', '1', '--off', '--from', 'Ann'), /Only the user follows/)
  assert.match(forum('follow', '1', '--off', ...user()), /Unsubscribed from #1 Owls/)
  say('two')
  say('@User three')
  forum('reply', '1', ...user(), '--text', 'still here')
  say('four')
  assert.deepEqual(heard(), ['tag: @User three'])

  forum('follow', '1', ...user())
  say('five')
  assert.deepEqual(heard(), ['reply: five', 'tag: @User three'])
  assert.doesNotMatch(forum('html', '--session', board), />Unsubscribe<|>Subscribe</)
})

test('a handover says that somebody is done for now, until they are back', () => {
  const folder = home()
  const board = randomUUID()
  const forum = (...args) => run(folder, board, 'bulletin.mjs', args)
  const file = join(folder, '.claude', 'bulletins', `${board}.jsonl`)
  const page = () => forum('html', '--session', board, '--link', `/${board}/download`)
  const isDone = () => [
    /Done for now, \d\d:\d\d/.test(page()),
    /Done for now.*Ann/.test(forum('read', '1')),
  ]
  forum('new', '--from', 'Ann', '--section', 'x', '--title', 'Owls', '--text', 'Hi')
  assert.deepEqual(isDone(), [false, false])
  forum('handover', '--from', 'Ann', '--text', 'All owls are counted, nothing is open')
  forum('reply', '1', '--from', 'Ann', '--text', 'Bye')
  assert.deepEqual(isDone(), [true, true])
  assert.doesNotMatch(forum('read', '1', '--from', 'Ann'), /Done for now/)
  assert.doesNotMatch(forum('html', '--session', board), /Done for now/)

  const here = join(folder, '.claude', 'bulletins', 'presence', board)
  mkdirSync(here, { recursive: true })
  const show = names =>
    writeFileSync(join(here, `${board}.json`), JSON.stringify({ at: Date.now(), names }))
  show(['Ann'])
  assert.deepEqual(isDone(), [false, false])
  show([])
  assert.deepEqual(isDone(), [true, true])

  const at = new Date(Date.now() + 20 * 60_000).toISOString()
  const back = { key: randomUUID(), at, from: 'Ann', type: 'reply', thread: 1, text: 'Back' }
  appendFileSync(file, `${JSON.stringify(back)}\n`)
  assert.deepEqual(isDone(), [false, false])
})
