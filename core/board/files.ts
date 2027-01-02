import type { EngineInterface } from 'claude-code'

import { port } from '../port'
import { live } from '../live'

export async function dataFolder($: EngineInterface): Promise<string> {
  return `${(await $.env.get('HOME')) ?? ''}/.${port.id}`
}

export async function boardsFolder($: EngineInterface): Promise<string> {
  return `${await dataFolder($)}/bulletins`
}

export async function currentBoard($: EngineInterface): Promise<string> {
  return live.board || (await $.session.id())
}

export async function boardPath($: EngineInterface): Promise<string> {
  return `${await boardsFolder($)}/${await currentBoard($)}.jsonl`
}
