import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { counted, dateOf, escape, html, show } from './html.mjs'
import { favicon, logo } from './logo.mjs'
import { meButton, meDialog } from './me.mjs'
import { BELL, QUESTION } from './parts.mjs'
import { iconStyles } from './text.mjs'

const LIMITS = { five_hour: '5 hours', seven_day: 'Week' }
const LOW = 25
const THEMES = [
  ['', 'Classic'],
  ['paper', 'Paper'],
  ['midnight', 'Midnight'],
  ['dystopia', 'Dystopia'],
  ['terminal', 'Terminal'],
]

const read = name => readFileSync(join(import.meta.dirname, name), 'utf8')

const styles = () => ['style.css', 'themes.css'].map(read).join('\n')

const ALWAYS = ['theme', 'search', 'paging', 'relations']

const LIVE = [
  'connection',
  'memes',
  'emojis',
  'compose',
  'post',
  'staff',
  'shouts',
  'memory',
  'questions',
  'alerts',
  'profile',
  'updates',
]

const scripts = isLive =>
  [...ALWAYS, ...(isLive ? LIVE : [])].map(name => read(join('client', `${name}.js`))).join('\n')

function limitLine({ kind, percentUsed, resetsAt }) {
  const isOver = resetsAt && Date.parse(resetsAt) < Date.now()
  const left = isOver ? 100 : Math.max(0, Math.floor(100 - percentUsed))
  const time = { weekday: 'short', hour: '2-digit', minute: '2-digit' }
  const when = resetsAt && !isOver ? `, resets ${show(resetsAt, time)}` : ''
  return `${LIMITS[kind]} <b${left <= LOW ? ' class="low"' : ''}>${left}%</b>${when}`
}

function usage(limits) {
  const lines = limits.filter(({ kind }) => LIMITS[kind]).map(limitLine)
  return lines.length > 0 && `<p class="usage">Usage left: ${lines.join(' &nbsp; ')}</p>`
}

function facesStyle({ everyone, faces }) {
  const drawn = [...everyone]
    .sort((one, two) => one.index - two.index)
    .map(({ id, index }) => `.face-${index}{background-image:url(${faces[id]})}`)
  return [...drawn, `.face-me{background-image:url(${faces.user})}`].join('\n')
}

function header({ title, threads, all, people, limits, download }) {
  const counts = [
    counted(threads.length, 'thread', 'threads'),
    counted(all.length, 'post', 'posts'),
    counted(people.length, 'member', 'members'),
  ]

  return html`
    <header class="top">
      <div class="brand">
        ${logo()}
        <div>
          <h1>${escape(title)}</h1>
          <p>${download ? '<span class="light own" role="status">Connecting</span> - ' : 'Bulletin forum: '}${counts.join(', ')}</p>
          ${usage(limits)}
        </div>
      </div>
      <div class="find">
        <input type="search" aria-label="Search posts, threads and members" placeholder="Posts, threads, members, #12">
      </div>
      ${download && html`<a class="save" href="${escape(download)}">Download a copy</a>`}
    </header>
  `
}

function tabs(forum) {
  const { teams, download } = forum
  return html`
    <nav class="tabs" aria-label="Main">
      <a href="#top">Forum</a>
      <a href="#members">Members</a>
      ${teams.length > 0 && '<a href="#teams">Teams</a>'}
      ${download && '<a href="#memory">Memory</a>'}
      <a href="#attachments">Attachments</a>
      ${download && html`<a class="alerts-tab" href="#alerts" title="Notifications" aria-label="Notifications">${BELL}<b class="news" hidden></b><span class="waiting" hidden>${QUESTION}<b></b></span></a>`}
      ${download && meButton(forum)}
    </nav>
  `
}

export function searchResults() {
  const table = name => html`
    <table class="box" id="found-${name.toLowerCase()}" data-name="${name}" hidden>
      <caption></caption>
      <tbody></tbody>
    </table>
  `

  return html`
    <section class="view" id="found" aria-live="polite">
      <h2></h2>
      <p class="small note"></p>
      ${['Members', 'Threads', 'Posts'].map(table)}
    </section>
  `
}

function footer({ madeAt, download }) {
  const when = dateOf(madeAt)
  const text = download
    ? `Live from the bulletin, updated ${when}.`
    : `Copy saved on ${when}. It doesn't update.`
  const option = ([value, label]) => html`<option value="${value}">${label}</option>`
  return html`
    <footer class="foot">
      <span>
        ${text}
      </span>
      <label class="themes own">Theme <select id="theme">${THEMES.map(option)}</select></label>
    </footer>
  `
}

export function layout(forum, { views, answer }) {
  const { title, download } = forum

  const parts = [
    '<!DOCTYPE html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escape(title)} - Bulletin forum</title><link rel="icon" href="${favicon()}">`,
    `<script>${read(join('client', 'head.js'))}</script>`,
    `<style>${styles()}\n.to-thread::before{background:url(${favicon()}) center/contain no-repeat}</style><style id="faces">${facesStyle(forum)}
${iconStyles(forum.icons).join('\n')}</style></head>`,
    `<body id="page"><div class="board">${header(forum)}${tabs(forum)}`,
    `<main>${views.join('\n')}</main>`,
    answer,
    `${footer(forum)}</div>`,
    download ? meDialog() : '',
    download ? '<div class="popups" role="status"></div>' : '',
    `<script>${scripts(!!download)}</script></body></html>`,
  ]

  return `${parts.join('\n')}\n`
}
