import type { Limit } from '../../types'

export const LIMITS: Record<string, string> = { five_hour: '5 hours', seven_day: 'Week' }

export function leftOf({ percentUsed, resetsAt }: Limit): number {
  if (resetsAt && Date.parse(resetsAt) < Date.now()) return 100
  return Math.max(0, Math.floor(100 - percentUsed))
}

export function levelOf(limit: Limit): 'error' | 'warning' | 'success' {
  const left = leftOf(limit)
  if (left <= 10) return 'error'
  return left <= 25 ? 'warning' : 'success'
}
