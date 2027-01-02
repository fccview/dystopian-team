import type { AgentInfo, EngineInterface } from 'claude-code'

import type { Port } from '../types'

export type NewAgent = Parameters<EngineInterface['agent']['spawn']>[0]
export type Started = { agentId?: AgentInfo['id'] | undefined } | null

type Wake = { agentId: string; name: string; text: string; run: () => Promise<boolean> }
type Start = { name: string; agent: NewAgent; run: (changed?: NewAgent) => Promise<Started> }

export type Own = {
  wake?: (given: Wake) => Promise<boolean>
  start?: (given: Start) => Promise<Started>
}

export const port = { id: 'claude', name: '', own: {} as Own }

export function start({ id, name }: Port, own: Own = {}) {
  port.id = id
  port.name = name
  port.own = own
}

export async function wakeWith(given: Wake): Promise<boolean> {
  return port.own.wake ? port.own.wake(given).catch(() => false) : given.run()
}

export async function startWith($: EngineInterface, name: string, agent: NewAgent) {
  const run = async (changed = agent): Promise<Started> => {
    const answer = await $.agent.spawn(changed).catch(() => null)
    return !answer || answer.deny !== undefined ? null : { agentId: answer.agentId }
  }
  return port.own.start ? port.own.start({ name, agent, run }).catch(() => null) : run()
}
