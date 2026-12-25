const QUOTED = 240

export const MIN_OPTIONS = 2
export const MAX_OPTIONS = 4

export const choiceOf = (option, index) => `${'ABCD'[index]}. ${option}`

const same = (one, two) => one.toLowerCase() === two.toLowerCase()

const isTagged = (text, name) => {
  const exact = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}])@${exact}(?![-_]?[\\p{L}\\p{N}])`, 'iu').test(text)
}

const untagged = text => text.replace(/@(?=[\p{L}\p{N}])/gu, '')

export function answerStart({ from, text }) {
  const line = untagged(text).replace(/`{3,}/g, '').replace(/\s+/g, ' ').trim()
  const quoted = line.length > QUOTED ? `${line.slice(0, QUOTED).trim()}...` : line
  return `@${from}\n\n> ${quoted}\n\n`
}

export const pickedAnswer = (post, index) =>
  `${answerStart(post)}I pick ${untagged(choiceOf(post.question.options[index], index))}`

export function answerTo(thread, post) {
  const posts = [thread, ...thread.replies]
  const start = posts.indexOf(post)
  const place = posts.findIndex(
    (one, index) => index > start && same(one.from, 'user') && isTagged(one.text, post.from),
  )
  return place === -1 ? null : place + 1
}

export const isOpen = (thread, post) =>
  !!post.question && !post.withdrawn && answerTo(thread, post) === null

export const openQuestions = threads =>
  threads
    .flatMap(thread =>
      thread.replies.map((post, index) => ({ thread, post, place: index + 2, at: post.at })),
    )
    .filter(({ thread, post }) => isOpen(thread, post))
    .sort((one, two) => one.at.localeCompare(two.at))
