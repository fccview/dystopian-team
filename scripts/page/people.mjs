import { idOf, isPerson } from './forum.mjs'
import { capital, dayOf, escape, html } from './html.mjs'

const RANKS = [
  [80, 5],
  [50, 4],
  [25, 3],
  [10, 2],
  [1, 1],
]

export const slug = name =>
  idOf(name).replace(/[^a-z0-9]/gu, letter => `_${letter.codePointAt(0).toString(36)}`)

export function peopleParts({ memberOf, leftOf, awake, download, shown }) {
  const user = (name, label = shown(name)) =>
    memberOf(name)
      ? html`<a class="user" href="#member-${slug(name)}">${escape(label)}</a>`
      : escape(label)

  const face = name => html`<span class="face face-${memberOf(name).index}"></span>`

  const tagged = (name, label) =>
    memberOf(name)
      ? html`<a class="user tagged" href="#member-${slug(name)}">${face(name)}${escape(isPerson(name) ? `@${shown(label.slice(1))}` : label)}</a>`
      : escape(isPerson(name) ? `@${shown(label.slice(1))}` : label)

  const status = name => {
    const gone = leftOf(name)
    if (gone) return html`<span class="status gone">${capital(gone.status)}</span>`
    if (!download || isPerson(name)) return ''
    return awake.has(idOf(name))
      ? '<span class="status on">Online</span>'
      : '<span class="status">Offline</span>'
  }

  const pips = name => {
    const { length } = memberOf(name).written
    const rank = RANKS.find(([least]) => length >= least)[1]
    return html`<div class="pips" aria-hidden="true">${'<i></i>'.repeat(rank)}</div>`
  }

  const facts = name => {
    const { joined, written, received } = memberOf(name)
    return html`
      <dl>
        <dt>Join date:</dt><dd>${dayOf(joined)}</dd>
        <dt>Posts:</dt><dd>${written.length}</dd>
        <dt>Reactions:</dt><dd>${received}</dd>
      </dl>
    `
  }

  const nameCell = name => html`
    <td class="mind-who"><div class="row">${face(name)}<b>${user(name)}</b></div></td>
  `

  return { user, tagged, face, status, pips, facts, nameCell }
}
