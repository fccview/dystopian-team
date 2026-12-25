import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const CLOSE = 5
const VARIANTS = /\uFE0F|[\u{1F3FB}-\u{1F3FF}]/gu

let list = null

export const allEmojis = () =>
  (list ??= JSON.parse(readFileSync(join(import.meta.dirname, 'emojis.json'), 'utf8')))

const plain = emoji => emoji.replace(VARIANTS, '')
const nameIn = given =>
  given
    .trim()
    .toLowerCase()
    .replace(/^:|:$/g, '')
    .replace(/[\s-]+/g, '_')

export function emojiFor(given) {
  const emojis = allEmojis()
  const code = given.trim().replace(/^:|:$/g, '')
  if (Object.hasOwn(emojis, code)) return emojis[code]
  if (Object.hasOwn(emojis, nameIn(given))) return emojis[nameIn(given)]
  const wanted = plain(given.trim())
  return wanted ? Object.values(emojis).find(one => plain(one) === wanted) : undefined
}

export function closeTo(given) {
  const words = nameIn(given)
    .split('_')
    .filter(word => word.length > 2)
  const score = name =>
    words.filter(word => name.split('_').some(part => part.startsWith(word) || word === part))
      .length *
      2 +
    words.filter(word => name.includes(word)).length
  return Object.keys(allEmojis())
    .map(name => ({ name, points: score(name) }))
    .filter(({ points }) => points > 0)
    .sort((one, two) => two.points - one.points || one.name.length - two.name.length)
    .slice(0, CLOSE)
    .map(({ name }) => name)
}
