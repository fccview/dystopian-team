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

export const sendRow = label => html`
  <div class="send">
    <button type="button" class="button">${label}</button>
    <span class="small state" role="status"></span>
  </div>
`

export const LOCKED =
  '<p class="stats locked">To post, react and change the team from here, open this page from the board with "open as web page", or type /bulletin page.</p>'
