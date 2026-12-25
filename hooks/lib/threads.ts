import type { Category, Member, Message, Thread } from '../../types'
import { MAIN, PERSON } from './names'

export type Event = Message & {
  type: string
  thread?: number
  section?: string
  title?: string
  post?: number
  emoji?: string
  role?: string
  gender?: string
  about?: string
  parent?: string
  kind?: string
  target?: string
}

export type Place = { thread: Thread; post: Message }

export function parse(line: string): Event[] {
  try {
    return [JSON.parse(line) as Event]
  } catch {
    return []
  }
}

function react<T extends Message>(message: T, emoji: string, from: string): T {
  const names = message.reactions?.[emoji] ?? []
  const next = names.includes(from) ? names.filter(name => name !== from) : [...names, from]
  return { ...message, reactions: { ...message.reactions, [emoji]: next } }
}

export function build(events: Event[]): Thread[] {
  return events.reduce<Thread[]>((all, event) => {
    const { type, thread, section, title, post, emoji, role, ...message } = event
    if (type === 'thread') {
      const started = {
        ...message,
        id: all.length + 1,
        section: section ?? 'general',
        title: title ?? message.text,
        replies: [],
      }
      return [...all, started]
    }
    return all.map(one => {
      if (one.id !== thread) return one
      if (type === 'reply') return { ...one, replies: [...one.replies, message] }
      if (type === 'withdraw') {
        const replies = one.replies.map(reply =>
          reply.key === event.target ? { ...reply, withdrawn: true } : reply,
        )
        return { ...one, replies }
      }
      if (type === 'react' && emoji && post === 1) return react(one, emoji, message.from)
      if (type === 'react' && emoji) {
        const replies = one.replies.map((reply, index) =>
          index + 2 === post ? react(reply, emoji, message.from) : reply,
        )
        return { ...one, replies }
      }
      if (type === 'move' && section) return { ...one, section }
      return type === 'solved' ? { ...one, solvedBy: message.from } : one
    })
  }, [])
}

export function categoriesOf(events: Event[]): Category[] {
  const found = new Map<string, Category>()
  for (const { type, section: name, about, parent } of events) {
    if (type !== 'category' || !name) continue
    found.set(name.toLowerCase(), { name, about, ...(parent && { parent }) })
  }
  return [...found.values()]
}

export function membersOf(events: Event[]): Member[] {
  const found = new Map<string, Member>([[MAIN.toLowerCase(), { name: MAIN }]])
  for (const { from, role } of events) {
    if (from === PERSON) continue
    const id = from.toLowerCase()
    const known = found.get(id)
    found.delete(id)
    found.set(id, { name: known?.name ?? from, role: role ?? known?.role })
  }
  return [...found.values()].reverse()
}

export function shoutsOf(events: Event[]): Message[] {
  return events
    .filter(({ type, from }) => type === 'shout' && from === PERSON)
    .map(({ key, at, from, text }) => ({ ...(key && { key }), at, from, text }))
}

export const messagesOf = (thread: Thread): Message[] => [thread, ...thread.replies]

export const lastOf = (thread: Thread): Message => thread.replies.at(-1) ?? thread

export const imagesOf = (thread: Thread) => messagesOf(thread).flatMap(post => post.images ?? [])

export const byTime = (one: Place, two: Place) => one.post.at.localeCompare(two.post.at)

export const newestFirst = (one: Thread, two: Thread) =>
  lastOf(two).at.localeCompare(lastOf(one).at)

export const ORDERS: Record<string, { label: string; sort: (one: Thread, two: Thread) => number }> =
  {
    latest: { label: 'latest activity', sort: newestFirst },
    most: {
      label: 'most replies',
      sort: (one, two) => two.replies.length - one.replies.length || newestFirst(one, two),
    },
    fewest: {
      label: 'fewest replies',
      sort: (one, two) => one.replies.length - two.replies.length || newestFirst(one, two),
    },
  }

export function summaryOf(thread: Thread): string {
  const totals = messagesOf(thread)
    .flatMap(post => Object.entries(post.reactions ?? {}))
    .reduce<Record<string, number>>(
      (all, [emoji, names]) => ({ ...all, [emoji]: (all[emoji] ?? 0) + names.length }),
      {},
    )
  return Object.entries(totals)
    .filter(([, count]) => count > 0)
    .map(([emoji, count]) => `${emoji} ${count}`)
    .join('  ')
}
