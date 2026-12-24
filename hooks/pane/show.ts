import type { EngineInterface } from 'claude-code'

import type { Thread } from '../../types'
import { PANE } from '../lib/names'
import { messagesOf } from '../lib/threads'
import { live } from '../live'
import { readQuery, updateOpened, updateReadCounts } from '../state'

const SCROLL_MS = 150

export async function showThread($: EngineInterface, thread: Thread, post?: number): Promise<void> {
  live.searched = await readQuery($)
  await updateReadCounts($, now => ({ ...now, [thread.at]: messagesOf(thread).length }))
  await updateOpened($, () => thread.id)
  if (post === undefined) return
  await $.clock.sleep(SCROLL_MS)
  await $.ui.scroll({ to: { key: `post-${post}` }, in: PANE, block: 'start' })
}
