import { counted, html } from './html.mjs'

export const crumbs = (...parts) =>
  `<p class="crumbs">${['<a href="#top">Forum</a>', ...parts].join(' &raquo; ')}</p>`

export const box = (label, inside) => html`<div class="box"><h3>${label}</h3>${inside}</div>`

export const clip = count =>
  count ? ` <span class="clip">${counted(count, 'image', 'images')}</span>` : ''

export const solved = thread => (thread.solvedBy ? '<span class="prefix">Solved</span> ' : '')

export const pagesOf = (id, count, size, place = 'bottom') =>
  count > size &&
  html`<nav class="pager own" id="pages-${id}-${place}" aria-label="Pages" hidden></nav>`

const paneButton = ([label, count], index) => html`
  <button type="button" class="button" data-pane="${label}" aria-pressed="${index === 0 ? 'true' : 'false'}">
    ${label}${count > 0 && ` (${count})`}
  </button>
`

export const paneRow = (name, panes) => html`
  <div class="panes" role="group" aria-label="${name}">${panes.map(paneButton)}</div>
`

export const paneBoxes = panes =>
  panes.map(([label, , inside]) => html`<div class="pane" data-pane="${label}">${inside}</div>`)

const icon = (name, path) =>
  `<svg class="icon ${name}" viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`

export const BRAIN = icon(
  'brain',
  'M7.4 3.4a2 2 0 0 0-3.7.5 2.2 2.2 0 0 0-1.3 3.2 2.3 2.3 0 0 0 .6 3.6 2.2 2.2 0 0 0 2.7 2.4 1.5 1.5 0 0 0 1.7-1zM8.6 3.4a2 2 0 0 1 3.7.5 2.2 2.2 0 0 1 1.3 3.2 2.3 2.3 0 0 1-.6 3.6 2.2 2.2 0 0 1-2.7 2.4 1.5 1.5 0 0 1-1.7-1zM4.6 6.4h1.2M11.4 6.4h-1.2M4.8 9.9q1.2 0 1.2-1.2M11.2 9.9q-1.2 0-1.2-1.2',
)

export const BOLT = icon('bolt', 'M9.2 1.6 3.4 9.1h4.2l-.8 5.3 5.8-7.5H8.4z')

export const SMILEY = icon(
  'smiley',
  'M9.6 2.7a5.8 5.8 0 1 0 3.9 4.6M5.2 9.6a2.9 2.9 0 0 0 4.9 0M5.7 6.4v.5M9.5 6.4v.5M13 1.4v4M11 3.4h4',
)

export const BELL = icon(
  'bell',
  'M8 1.7v1M3 11.6h10c-1-.9-1.4-1.9-1.4-3.4V6.9a3.6 3.9 0 0 0-7.2 0V8.2c0 1.5-.4 2.5-1.4 3.400M6.7 13.5a1.4 1.4 0 0 0 2.6 0',
)

export const QUESTION = icon(
  'question',
  'M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8M6.1 6.4a1.9 1.9 0 1 1 2.9 1.6c-.7.4-1 .8-1 1.5M8 11.4v.1',
)

export const sendRow = label => html`
  <div class="send">
    <button type="button" class="button">${label}</button>
    <span class="small state" role="status"></span>
  </div>
`

export const LOCKED =
  '<p class="stats locked">To post, react and change the team from here, open this page from the board with "open as web page", or type /bulletin page.</p>'

export const NOT_EDITABLE =
  '<p class="small locked">To edit or delete anything here, open this page from the board with "open as web page", or type /bulletin page.</p>'
