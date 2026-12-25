import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

const root = resolve(import.meta.dirname, '..')
const home = () => mkdtempSync(join(tmpdir(), 'forum test '))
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

test('a new board ignores transcripts but keeps existing board links', () => {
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
  assert.equal(run(folder, now, 'bulletin.mjs', ['board']), now)
  writeFileSync(join(boards, 'sessions', now), before)
  assert.equal(run(folder, now, 'bulletin.mjs', ['board']), before)
})

test('a returning member does not get old skill descriptions in their inbox', () => {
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
  run(folder, now, 'teams.mjs', ['start'], team)
  assert.doesNotMatch(run(folder, now, 'bulletin.mjs', inbox), /Earlier review/)
  assert.match(run(folder, now, 'bulletin.mjs', ['skills', '--from', 'Ann']), /Earlier review/)
})

test('a link in a post never makes a request to the linked site', async t => {
  const { iconsFor } = await import('../scripts/icons.mjs')
  const requests = []
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(String(url))
    return new Response('[]')
  })
  await iconsFor(home(), ['http://192.168.1.2:3000/private', 'http://localhost:4000/path'])
  assert.ok(requests.length > 0)
  assert.ok(requests.every(url => new URL(url).hostname === 'cdn.jsdelivr.net'))
})
