import type { EngineInterface } from 'claude-code'

import type { Limit } from '../../types'
import { LIMITS } from '../lib/limits'
import { updateLimits } from '../state'
import { boardsFolder } from './files'

async function savedLimits($: EngineInterface, path: string): Promise<Limit[]> {
  try {
    return (await $.fs.exists(path)) ? (JSON.parse(await $.fs.read(path)) as Limit[]) : []
  } catch {
    return []
  }
}

export async function saveLimits($: EngineInterface, measured: readonly Limit[]): Promise<void> {
  const path = `${await boardsFolder($)}/usage.json`
  const saved = await savedLimits($, path)
  const next = Object.keys(LIMITS).flatMap(kind => {
    const isKind = (limit: Limit) => limit.kind === kind
    const one = measured.find(isKind) ?? saved.find(isKind)
    if (!one) return []
    const { percentUsed, resetsAt } = one
    return [{ kind, percentUsed, ...(resetsAt && { resetsAt }) }]
  })
  const text = JSON.stringify(next)
  await updateLimits($, now => (JSON.stringify(now) === text ? now : next))
  if (measured.length > 0 && text !== JSON.stringify(saved)) await $.fs.write(path, text)
}
