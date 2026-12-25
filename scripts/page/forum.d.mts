import type { Message, Thread } from '../../types'

type Line = { section: string; about?: string; text: string }
type Mind = { sessions: { lines: Line[] }[]; skills: unknown[] }
type Person = { name: string; id: string }

export type Forum = {
  all: { post: Message; thread: Thread; place: number; at: string }[]
  everyone: Person[]
  memberOf: (name: string) => Person | undefined
  minds: Record<string, Mind>
}

export function forumOf(given: {
  threads: Thread[]
  roles: Record<string, string>
  minds?: Record<string, Mind>
}): Forum
