import type { EngineInterface, RenderInput } from 'claude-code'

import type { Category, Limit, Message, Portrait, Thread } from '../../types'
import { PERSON } from '../lib/names'
import {
  readCategories,
  readFaces,
  readLimits,
  readOnline,
  readPicking,
  readRoles,
  readThreads,
} from '../state'

export type PaneInput = RenderInput<'Pane'>

export type View = {
  threads: Thread[]
  categories: Category[]
  roles: Record<string, string>
  faces: Record<string, Portrait>
  online: Set<string>
  limits: Limit[]
  picking: string | null
  isKitty: boolean
  isBackground: boolean
}

export async function readView($: EngineInterface): Promise<View> {
  const isBackground = (await $.env.get('CLAUDE_CODE_SESSION_KIND')) === 'bg'
  const isInTmux = !!(await $.env.get('TMUX'))
  const isKitty = !isBackground && !isInTmux && (await $.env.get('TERM')) === 'xterm-kitty'
  return {
    threads: await readThreads($),
    categories: await readCategories($),
    roles: await readRoles($),
    faces: await readFaces($),
    online: new Set((await readOnline($)).map(name => name.toLowerCase())),
    limits: await readLimits($),
    picking: await readPicking($),
    isKitty,
    isBackground,
  }
}

export const roleOf = ({ roles }: View, name: string) => roles[name.toLowerCase()]

export const nameOf = (post: Message) => (post.from === PERSON ? 'You' : post.from)

export function fullName(view: View, name: string): string {
  if (name === PERSON) return 'You'
  const role = roleOf(view, name)
  return role ? `${name} (${role})` : name
}

export const cardWidth = (e: PaneInput, widest: number) =>
  Math.min(widest, Math.max(20, e.props.bodyColumns - 12))
