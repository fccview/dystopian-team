import type { EngineInterface } from 'claude-code'

import { live } from '../live'

export async function claudeFolder($: EngineInterface): Promise<string> {
  return `${(await $.env.get('HOME')) ?? ''}/.claude`
}

export async function boardsFolder($: EngineInterface): Promise<string> {
  return `${await claudeFolder($)}/bulletins`
}

export async function currentBoard($: EngineInterface): Promise<string> {
  return live.board || (await $.session.id())
}

export async function boardPath($: EngineInterface): Promise<string> {
  return `${await boardsFolder($)}/${await currentBoard($)}.jsonl`
}
