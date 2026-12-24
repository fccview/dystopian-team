import type { Register } from 'claude-code'

import { join, refresh } from './board/board'
import { countWork, holdBack, keepOut, nudgeFor, skillNudgeFor } from './board/memory'
import { noteFor } from './board/notes'
import { drawFaces, showPresence } from './board/people'
import { pickTag } from './board/suggest'
import { saveLimits } from './board/usage'
import { readWeb } from './board/web'
import { DESCRIPTION, runCommand, sendOutbox } from './command'
import { Pane } from './pane/pane'
import { readTagging, readUsers, updateTagging } from './state'

const POLL_MS = 1_500

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const measure = async () => saveLimits($, (await $.session.usage()).rateLimits)
    const poll = async () => {
      await refresh($)
      await sendOutbox($)
      await readWeb($)
      await showPresence($)
      await drawFaces($)
    }
    await $.command.register({ name: 'bulletin', description: DESCRIPTION })
    await join($).catch(() => undefined)
    void refresh($)
    void measure().catch(() => undefined)
    $.clock.every(POLL_MS, () => void poll().catch(() => undefined))
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await saveLimits($, e.rateLimits).catch(() => undefined)
    return next(e)
  })

  on('command.run', { command: 'bulletin' }, async ($, e) => ({
    text: await runCommand($, e.args),
  }))

  on('tool.call', async ($, e, next) => {
    const { command, file_path: file, path } = e as Record<string, unknown>
    const given = [command, file, path].filter(one => typeof one === 'string').join('\n')
    const refused = e.agentId ? await keepOut($, e.agentId, given).catch(() => null) : null
    if (refused) return { deny: refused }

    const answer = await next(e)
    if (answer.deny !== undefined) return answer
    const run = e.tool === 'Bash' && typeof command === 'string' ? command : ''
    const note = await noteFor($, e.agentId, run).catch(() => null)
    const loop = e.agentId ?? 'main'
    if (run) countWork(loop, run)
    const name = (await readUsers($))[loop]
    const nudge = name ? await nudgeFor($, loop, name).catch(() => null) : null
    const skillNudge = name ? await skillNudgeFor($, loop, name).catch(() => null) : null
    const added = [note, nudge, skillNudge].filter(one => one !== null)
    return added.length ? { ...answer, context: [...(answer.context ?? []), ...added] } : answer
  })

  on('classic.SubagentStop', async ($, e, next) => {
    const answer = await next(e)
    if (answer.block || answer.preventContinuation || e.stop_hook_active) return answer
    const block = await holdBack($, e.agent_id).catch(() => null)
    return block ? { ...answer, block } : answer
  })

  on('ui.key', { requestId: 'bulletin', key: /^(tab|return|up|down)$/ }, async ($, e, next) => {
    const now = await readTagging($)
    const chosen = now?.members[now.index]
    if (!now || !chosen || e.shift || e.ctrl) return next(e)
    if (e.key === 'up' || e.key === 'down') {
      const step = e.key === 'down' ? 1 : now.members.length - 1
      const index = (now.index + step) % now.members.length
      await updateTagging($, () => ({ ...now, index }))
      return {}
    }
    void pickTag($, chosen).catch(() => $.ui.toast("Couldn't fill in the name."))
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: 'bulletin' }, async ($, e) => Pane($, e))
}
