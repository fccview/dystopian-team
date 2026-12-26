import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

const root = resolve(import.meta.dirname, '..')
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
})
