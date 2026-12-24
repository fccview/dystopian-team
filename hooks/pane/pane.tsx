import type { EngineInterface } from 'claude-code'

import { readOpened, readWriting } from '../state'
import { Composer } from './composer'
import { EmptyForum, Forum } from './forum'
import { ThreadPage } from './thread'
import { readView } from './view'
import type { PaneInput } from './view'

export async function Pane($: EngineInterface, e: PaneInput) {
  const writing = await readWriting($)
  if (writing) return Composer($, e, writing)
  const view = await readView($)
  if (view.threads.length === 0) return EmptyForum($, e, view)
  const openId = await readOpened($)
  const open = view.threads.find(thread => thread.id === openId)
  return open ? ThreadPage($, e, view, open) : Forum($, e, view)
}
