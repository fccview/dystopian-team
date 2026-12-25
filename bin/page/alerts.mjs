import { isPerson, newest, postsOf } from './forum.mjs'
import { brief, dateOf, escape, html } from './html.mjs'
import { crumbs } from './parts.mjs'

const MOST = 1000
const TAGS_PERSON = /(?<![\w@])@user(?![\w-])/i

const KINDS = [
  ['tag', 'Direct tags'],
  ['reply', 'Subscribed threads'],
  ['reaction', 'Reactions'],
]

function whatHappened(post, isSubscribed) {
  if (TAGS_PERSON.test(post.text)) return 'tagged you'
  if (post.everyone) return 'tagged everyone'
  return isSubscribed ? 'replied' : null
}

const reactionAlerts = (thread, post, place) =>
  (post.given ?? [])
    .filter(({ from }) => !isPerson(from))
    .map(({ from, emoji, at }) => ({
      id: `${post.key ?? post.at}-${from}-${emoji}`,
      kind: 'reaction',
      at,
      thread,
      place,
      title: `${from} reacted ${emoji} to your post in ${thread.title}`,
      text: post.text,
    }))

function alertsIn(thread) {
  const posts = postsOf(thread)
  const first = posts.findIndex(({ from }) => isPerson(from))
  return posts.flatMap((post, index) => {
    const place = index + 1
    if (post.question) return []
    if (isPerson(post.from)) return reactionAlerts(thread, post, place)
    const did = whatHappened(post, first >= 0 && index > first)
    if (!did) return []
    return {
      id: post.key ?? post.at,
      kind: did === 'replied' ? 'reply' : 'tag',
      at: post.at,
      thread,
      place,
      title: `${post.from} ${did} in ${thread.title}`,
      text: post.text,
    }
  })
}

export function alertsView({ threads, voiced, questionList }) {
  const sent = threads.flatMap(alertsIn).sort(newest)

  const shown = KINDS.flatMap(([kind]) =>
    sent.filter(one => one.kind === kind).slice(0, MOST),
  ).sort(newest)

  const kindButton = ([kind, label]) =>
    html`<button type="button" class="button" data-kind="${kind}" data-label="${label}">${label}</button>`

  const row = ({ id, kind, at, thread, place, title, text }) => {
    const data = [
      `data-alert="${escape(id)}" data-kind="${kind}"`,
      `data-at="${escape(at)}" data-thread="thread-${thread.id}"`,
    ].join(' ')

    return html`
      <tr ${data}>
        <td>
          <a class="title" href="#thread-${thread.id}-post-${place}">${escape(title)}</a>
          <div class="small">${escape(brief(voiced(text)))}</div>
        </td>
        <td class="when">${dateOf(at)}</td>
      </tr>
    `
  }

  return html`
    <section class="view" id="alerts">
      ${crumbs('Notifications')}
      ${questionList()}
      <div class="read-row">
        <div class="kinds own" role="group" aria-label="Kind of notification">
          ${KINDS.map(kindButton)}
        </div>
        <button type="button" class="button read-all">Mark all as read</button>
      </div>
      <table class="box">
        <caption>
          Notifications
          <span>Posts that tag you, replies in threads you posted in, and reactions to your posts</span>
        </caption>
        <tbody>
          ${shown.map(row)}
          <tr class="none"><td colspan="2">Nothing here yet.</td></tr>
        </tbody>
      </table>
      <nav class="pager own" aria-label="Notification pages" hidden></nav>
    </section>
  `
}
