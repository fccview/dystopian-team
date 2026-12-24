import type { Message, Thread } from '../../types'
import { same } from './names'
import { oneLine } from './text'
import { messagesOf } from './threads'
import type { Place } from './threads'

const SNIPPET = 220
const LEAD_IN = 60
const FROM = /^from:(.+)$/

export type Hit = Place & { index: number }

export const wordsOf = (text: string): string[] =>
  [...text.matchAll(/"([^"]+)"|(\S+)/g)]
    .map(match => (match[1] ?? match[2] ?? '').replaceAll('"', '').toLowerCase().trim())
    .filter(Boolean)

export const hasWords = (text: string, words: string[]) =>
  words.every(word => text.toLowerCase().includes(word))

export const bodyOf = (post: Message): string =>
  oneLine([post.text, post.where ?? '', ...(post.images ?? []).map(one => one.alt)].join(' '))

const withoutNames = (words: string[]) => words.filter(word => !FROM.test(word))

export function hitsIn(all: Thread[], words: string[]): Hit[] {
  const authors = words.flatMap(word => FROM.exec(word)?.[1] ?? [])
  const rest = withoutNames(words)
  return all
    .flatMap(thread => messagesOf(thread).map((post, index) => ({ thread, post, index })))
    .filter(({ thread, post }) => {
      const body = bodyOf(post).toLowerCase()
      const isWritten = rest.length === 0 || rest.some(word => body.includes(word))
      const isByAuthor = authors.every(name => same(post.from, name))
      return isByAuthor && isWritten && hasWords(`${body} ${post.from} ${thread.title}`, rest)
    })
    .sort((one, two) => two.post.at.localeCompare(one.post.at))
}

export function partsOf(text: string, words: string[]): { text: string; isHit: boolean }[] {
  const rest = withoutNames(words)
  if (rest.length === 0) return [{ text, isHit: false }]
  const escaped = rest.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return text
    .split(new RegExp(`(${escaped.join('|')})`, 'gi'))
    .map((part, index) => ({ text: part, isHit: index % 2 === 1 }))
    .filter(part => part.text)
}

export function snippetOf(text: string, words: string[]): string {
  const places = words.map(word => text.toLowerCase().indexOf(word)).filter(place => place >= 0)
  const start = Math.max(0, Math.min(...(places.length ? places : [0])) - LEAD_IN)
  const end = start + SNIPPET
  return `${start > 0 ? '...' : ''}${text.slice(start, end)}${end < text.length ? '...' : ''}`
}
