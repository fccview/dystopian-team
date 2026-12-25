import type { EngineInterface } from 'claude-code'

import { PERSON } from '../lib/names'
import { updateTyped } from '../state'

type Result = { exitCode: number | null; stdout: string; stderr: string }

export type Failure = { error: string }
export type Outcome = { text: string } | Failure

export function scriptPath($: EngineInterface) {
  return `${$.plugin.root}/bin/bulletin.mjs`
}

export async function runBulletin($: EngineInterface, args: string[], stdin?: string) {
  const command = ['node', scriptPath($), ...args]
  return stdin === undefined ? $.process.run(command) : $.process.run(command, { stdin })
}

export async function openOutside($: EngineInterface, target: string) {
  return $.process.run(['node', `${$.plugin.root}/bin/open.mjs`, target])
}

export async function runTeams($: EngineInterface, args: string[], stdin: string) {
  return $.process.run(['node', `${$.plugin.root}/bin/teams.mjs`, ...args], { stdin })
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
