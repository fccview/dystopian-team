import type { Member } from '../types'
import type { Moment } from './lib/moments'

type Job = () => Promise<void>

export const live = {
  board: '',
  size: -1,
  people: '',
  members: [] as Member[],
  left: new Set<string>(),
  moments: [] as Moment[],
  kept: new Map<string, string>(),
  steps: new Map<string, number>(),
  asked: new Set<string>(),
  draft: '',
  searched: '',
  outbox: [] as Job[],
}
