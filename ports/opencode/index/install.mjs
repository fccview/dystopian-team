#!/usr/bin/env node
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { PORT } from '../port.mjs'
import { skillsFor } from '../../../scripts/skills.mjs'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const PLUGIN = 'dystopian-team'
const STAMP = '.bundle-stamp'
const OLD_SKILLS = 'dystopian-team-bundled'
const OLD_COMMAND = '<!-- dystopian-team-opencode-command -->'

const COPIED = [
  'LICENSE',
  '.claude-plugin/plugin.json',
  'scripts',
  'skills',
  'core',
  'types',
  ...readdirSync(join(repo, 'ports'), { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .flatMap(({ name }) => ['port.mjs', 'port.d.mts'].map(file => `ports/${name}/${file}`)),
  ...readdirSync(join(repo, 'ports/opencode'))
    .filter(name => !['index', 'tests'].includes(name))
    .map(name => `ports/opencode/${name}`),
]

const fail = message => {
  console.error(message)
  process.exit(1)
}

const args = process.argv.slice(2)
const flag = args.indexOf('--dest')
if (flag >= 0 && !args[flag + 1]) fail('--dest needs a folder: your OpenCode config folder.')

const config =
  flag >= 0
    ? resolve(args[flag + 1])
    : process.env.OPENCODE_CONFIG_DIR ||
      join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'opencode')

const textOf = path => (existsSync(path) ? readFileSync(path, 'utf8') : '')

const isOurs = folder => textOf(join(folder, STAMP)).startsWith(`${PLUGIN}@`)

const target = join(config, 'plugins', PLUGIN)
const skills = skillsFor(target, PORT.id).map(skill => ({
  ...skill,
  folder: join(config, 'skills', skill.name),
}))

const taken = [target, ...skills.map(({ folder }) => folder)].find(
  folder => existsSync(folder) && !isOurs(folder),
)
if (taken)
  fail(
    `Refusing to replace ${taken}: this script didn't install it. Remove it yourself, then run this again.`,
  )

const { version } = JSON.parse(readFileSync(join(repo, '.claude-plugin', 'plugin.json'), 'utf8'))
const stamp = `${PLUGIN}@${version}+opencode\n`
const temp = join(config, `.${PLUGIN}.tmp-${process.pid}`)

const write = (path, text) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

try {
  rmSync(temp, { recursive: true, force: true })
  for (const path of COPIED) cpSync(join(repo, path), join(temp, path), { recursive: true })
  cpSync(
    join(repo, 'ports/opencode/claude-code.mjs'),
    join(temp, 'node_modules/claude-code/index.mjs'),
  )
  write(
    join(temp, 'node_modules/claude-code/package.json'),
    '{ "name": "claude-code", "type": "module", "main": "index.mjs" }\n',
  )
  write(join(temp, 'index.ts'), "export { default } from './ports/opencode/server'\n")
  write(join(temp, 'tui.tsx'), "export { default } from './ports/opencode/tui'\n")
  write(join(temp, STAMP), stamp)
  rmSync(target, { recursive: true, force: true })
  mkdirSync(dirname(target), { recursive: true })
  renameSync(temp, target)
} finally {
  rmSync(temp, { recursive: true, force: true })
}

for (const { folder, text } of skills) {
  write(join(folder, 'SKILL.md'), text)
  write(join(folder, STAMP), stamp)
}

const oldSkills = join(config, 'skills', OLD_SKILLS)
if (isOurs(oldSkills)) rmSync(oldSkills, { recursive: true, force: true })

const oldCommand = join(config, 'commands', 'bulletin.md')
if (textOf(oldCommand).includes(OLD_COMMAND)) rmSync(oldCommand)

console.log(`Installed Dystopian Team for OpenCode in ${target}`)
console.log(`Skills: ${skills.map(({ name }) => name).join(', ')}`)
console.log('Now run "opencode service restart", open OpenCode and ask it to start a forum team.')
console.log('Type /bulletin to read along.')
