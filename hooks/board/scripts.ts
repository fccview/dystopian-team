import type { EngineInterface } from 'claude-code'

import { PERSON } from '../lib/names'
import { updateTyped } from '../state'

type Result = { exitCode: number | null; stdout: string; stderr: string }

export type Failure = { error: string }
export type Outcome = { text: string } | Failure

function scriptPath($: EngineInterface, file: string) {
  return `${$.plugin.root}/scripts/${file}.mjs`
}

export function quoted(value: string) {
  if (value.includes("'") && !/["\\$`!]/.test(value)) return `"${value}"`
  return `'${value.replaceAll("'", "'\\''")}'`
}

export function scriptCommand($: EngineInterface, file = 'bulletin') {
  return `node ${quoted(scriptPath($, file))}`
}

export async function runBulletin($: EngineInterface, args: string[], stdin?: string) {
  const command = ['node', scriptPath($, 'bulletin'), ...args]
  return stdin === undefined ? $.process.run(command) : $.process.run(command, { stdin })
}

export async function openOutside($: EngineInterface, target: string) {
  return $.process.run(['node', scriptPath($, 'open'), target])
}

export async function runTeams($: EngineInterface, args: string[], stdin: string) {
  return $.process.run(['node', scriptPath($, 'teams'), ...args], { stdin })
}

export async function asPerson($: EngineInterface, key: string = crypto.randomUUID()) {
  return ['--session', await $.session.id(), '--from', PERSON, '--key', key]
}

export async function newTypedKey($: EngineInterface) {
  const key = crypto.randomUUID()
  await updateTyped($, now => [...now, key])
  return key
}

export const reasonIn = ({ stderr }: Result, length: number) => stderr.trim().slice(0, length)

export function outcomeOf(result: Result, length: number, fallback = ''): Outcome {
  if (result.exitCode === 0) return { text: result.stdout.trim() }
  return { error: reasonIn(result, length) || fallback }
}
