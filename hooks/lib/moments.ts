import { PERSON, same } from './names'
import type { Event } from './threads'

export type Moment = { name: string; at: string; text: string }

const KEEPING = ['saved', 'nothing', 'skill']

export function momentsOf(events: Event[]): Moment[] {
  const posts: string[][] = []
  const found: Moment[] = []
  for (const { type, thread = 0, from, at, post = 0, emoji } of events) {
    if (type === 'thread') posts.push([from])
    const inside = posts[thread - 1]
    if (!inside) continue
    const others = [...new Set(inside)].filter(name => name !== PERSON && !same(name, from))
    if (type === 'reply') {
      inside.push(from)
      if (from === PERSON) {
        const text = `the user replied in thread ${thread}`
        found.push(...others.map(name => ({ name, at, text })))
      }
    }
    if (type === 'solved') {
      const involved = [...others, ...(from === PERSON ? [] : [from])]
      found.push(...involved.map(name => ({ name, at, text: `thread ${thread} was solved` })))
    }
    const author = inside[post - 1]
    const isVerdict = type === 'react' && (emoji === '✅' || emoji === '👎')
    if (isVerdict && author && author !== PERSON && !same(author, from)) {
      const who = from === PERSON ? 'the user' : from
      const verdict = emoji === '✅' ? 'confirmed' : 'disagreed with'
      found.push({ name: author, at, text: `${who} ${verdict} your post in thread ${thread}` })
    }
  }
  return found
}

export function keptIn(events: Event[], kinds = KEEPING): Map<string, string> {
  return new Map(
    events
      .filter(({ type, kind = '' }) => type === 'memory' && kinds.includes(kind))
      .map(({ from, at }) => [from.toLowerCase(), at]),
  )
}
