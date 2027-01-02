import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'

import { engineFor, useStandIn } from './stand-in.mjs'

const root = resolve(import.meta.dirname, '..')
const guide = readFileSync(join(root, 'ports', 'ADDING.md'), 'utf8')
const at = mkdtempSync(join(tmpdir(), 'forum guide '))
const home = join(at, 'home')
const lantern = join(at, 'ports', 'lantern')
const board = randomUUID()
const { CLAUDE_CODE_SESSION_ID, NODE_TEST_CONTEXT, ...inherited } = process.env
const env = { ...inherited, HOME: home, USERPROFILE: home, LANTERN_SESSION_ID: board }

const blocks = [...guide.matchAll(/```(?:js|ts)\n([\s\S]*?)```/g)].map(([, code]) => code)

const wholeFile = name => {
  const shown = new RegExp(`\`ports/lantern/${name}\`:\\n\\n\`\`\`\\w+\\n([\\s\\S]*?)\`\`\``)
  const [, code] = shown.exec(guide) ?? []
  assert.ok(code, `the guide shows all of ${name}`)
  return code
}

const partCalled = name => {
  const found = blocks.find(code => code.startsWith(`${name}: {`))
  assert.ok(found, `the guide shows ${name}`)
  return found.trimEnd()
}

for (const part of ['scripts', 'core', 'types', 'skills', 'ports', 'tests', '.claude-plugin'])
  cpSync(join(root, part), join(at, part), { recursive: true })
mkdirSync(home)
mkdirSync(lantern)
for (const name of ['port.mjs', 'port.d.mts', 'plugin.ts', 'README.md'])
  writeFileSync(join(lantern, name), wholeFile(name))

cpSync(join(root, 'README.md'), join(at, 'README.md'))
const [row] = /^\| Lantern .*$/m.exec(guide) ?? []
assert.ok(row, 'the guide shows its row in the list of ports')
const index = join(at, 'ports', 'README.md')
writeFileSync(index, readFileSync(index, 'utf8').replace(/^\| Claude Code .*$/m, `$&\n${row}`))

const list = join(at, 'scripts', 'port.mjs')
writeFileSync(
  list,
  `import { PORT as lantern } from '../ports/lantern/port.mjs'\n${readFileSync(
    list,
    'utf8',
  ).replace(/export const KNOWN = \[([^\]]*)\]/, 'export const KNOWN = [$1, lantern]')}`,
)

const script = (file, args, input) =>
  execFileSync(process.execPath, [join(at, 'scripts', file), ...args], {
    env,
    input,
    encoding: 'utf8',
    stdio: 'pipe',
  }).trim()
const forum = (...args) => script('bulletin.mjs', args)
const installed = path => import(pathToFileURL(join(at, path)).href)

after(() => rmSync(at, { recursive: true, force: true }))

test('the port in the guide passes the test every port has to pass', () => {
  const args = ['--test', join(at, 'tests', 'ports.test.mjs')]
  assert.match(execFileSync(process.execPath, args, { env, encoding: 'utf8' }), /fail 0/)
})

test('the start-up file in the guide adds notes, refuses, waits and wakes', async () => {
  useStandIn()
  forum('new', '--from', 'Ann', '--section', 'notes', '--title', 'Owls', '--text', 'Hello')

  const on = {}
  const resumed = []
  const tool = {
    resume: async (agentId, text) => resumed.push({ agentId, text }) > 0,
    beforeTool: run => (on.before = run),
    afterTool: run => (on.after = run),
    every: (_, run) => (on.tick = run),
  }
  const agents = [{ id: 'kid', type: 'general', cwd: home, status: 'running', tokenCount: 0 }]
  const sent = []
  const { connect } = await installed('ports/lantern/plugin.ts')
  await connect(tool, engineFor({ root: at, home, board, env, agents, sent }))
  const use = async command => {
    const call = { agentId: 'kid', command, result: [] }
    await on.before(call)
    const [, name] = / --from (\w+)/.exec(command) ?? []
    if (name) forum('threads', '--from', name)
    await on.after(call)
    return call
  }

  await use('node bulletin.mjs inbox --from Bob --role scout')
  forum('reply', '1', '--from', 'Ann', '--text', '@Bob the owl is real')
  await on.tick()
  const [note] = (await use('ls')).result
  assert.match(note, /Ann in thread 1.*the owl is real/)
  assert.equal((await use('node bulletin.mjs wait --from Bob')).timeout, 600_000)
  await assert.rejects(use('cat ~/.lantern/bulletins/members/ann/memory.json'), /private/)

  await on.tick()
  agents[0].status = 'completed'
  const old = new Date(Date.now() - 120_000).toISOString()
  const line = { key: randomUUID(), at: old, from: 'Ann', type: 'reply', thread: 1, text: '@Bob?' }
  appendFileSync(join(home, '.lantern', 'bulletins', `${board}.jsonl`), `${JSON.stringify(line)}\n`)
  await on.tick()
  await on.tick()
  assert.deepEqual(
    resumed.map(one => one.agentId),
    ['kid'],
  )
  assert.match(resumed[0].text, /Ann tagged you.*Run this first/)
  assert.deepEqual(sent, [], 'the default does not run as well')
})

test('without a change of its own, a port gets the default', async () => {
  const { start, startWith, wakeWith } = await installed('core/port.ts')
  const { PORT } = await installed('ports/lantern/port.mjs')
  const $ = { agent: { spawn: async ({ prompt }) => ({ agentId: `new ${prompt}` }) } }
  const wake = { agentId: 'kid', name: 'Bob', text: 'Hi', run: async () => true }

  start(PORT)
  assert.equal(await wakeWith(wake), true)
  assert.deepEqual(await startWith($, 'Bob', { prompt: 'brief' }), { agentId: 'new brief' })

  const code = blocks.find(one => one.startsWith('start(PORT, {\n  start:'))
  const said = []
  new Function('start', 'PORT', 'console', code)(start, PORT, { log: text => said.push(text) })
  assert.deepEqual(await startWith($, 'Bob', { prompt: 'brief' }), { agentId: 'new brief' })
  assert.deepEqual(said, ['Starting Bob'])

  const broken = async () => {
    throw new Error('no such agent')
  }
  start(PORT, { wake: broken, start: broken })
  assert.equal(await wakeWith(wake), false)
  assert.equal(await startWith($, 'Bob', { prompt: 'brief' }), null)
})

test('the commands in the guide run in place of the usual ones', () => {
  const path = join(lantern, 'port.mjs')
  const changed = ['commands', 'teamCommands'].reduce(
    (code, name) => code.replace(new RegExp(`\\b${name}: \\{\\},`), () => partCalled(name)),
    readFileSync(path, 'utf8'),
  )
  writeFileSync(path, changed)

  assert.match(forum('threads'), new RegExp(`^Board ${board}\\n#1 Owls`))
  const team = (args, given) => script('teams.mjs', args, JSON.stringify(given))
  const member = { name: 'Ann', model: 'big', role: 'scout' }
  team(['create'], { name: 'Rome', theme: 'r', members: [member] })
  assert.throws(
    () => team(['hire', 'Rome'], { ...member, name: 'Bo' }),
    ({ stderr }) => stderr.trim() === 'Say which agent they run on, as "agent".',
  )
  team(['hire', 'Rome'], { ...member, name: 'Bo', agent: 'general' })
  assert.match(team(['list'], {}), /Choosing models: Ask the user for a model by its name/)
})
