import { byActivity, imagesIn, isPerson, lastOf, postsOf } from './forum.mjs'
import { counted, dateOf, escape, html } from './html.mjs'
import { SMILEY, box, clip, crumbs, pagesOf, solved } from './parts.mjs'
import { slug } from './people.mjs'

const HOT = 25
const THREADS_A_PAGE = 10
const POSTS_A_PAGE = 20

const caption = (label, about) =>
  html`<caption>${escape(label)}${about && html`<span>${escape(about)}</span>`}</caption>`

const lookOf = ({ solvedBy, replies }) => {
  if (solvedBy) return 'done'
  return replies.length >= HOT ? 'hot' : ''
}

export function placesIn({ threads, categories }) {
  const recent = [...threads].sort(byActivity)
  const inSections = Object.groupBy(recent, ({ section }) => section)
  const categoryOf = name => categories.find(one => one.name === name)
  const parentOf = name => categoryOf(name)?.parent
  const names = [...categories.map(({ name }) => name), ...Object.keys(inSections)]
  return {
    parentOf,
    inSections,
    aboutOf: name => categoryOf(name)?.about,
    subsOf: name => categories.filter(({ parent }) => parent === name).map(one => one.name),
    within: name => recent.filter(({ section }) => section === name || parentOf(section) === name),
    tops: [...new Set(names)].filter(name => !parentOf(name)),
  }
}

export function threadParts({ user }) {
  const lastPost = thread => html`
    <a href="#thread-${thread.id}-post-${thread.replies.length + 1}">${dateOf(lastOf(thread).at)}</a>
    <br>by ${user(lastOf(thread).from)}
  `

  const row = thread => html`
    <tr data-find="${escape(`${thread.title} ${thread.section}`)}" class="${lookOf(thread)}">
      <td class="icon"><span class="folder" aria-hidden="true"></span></td>
      <td>
        ${solved(thread)}
        <a class="title" href="#thread-${thread.id}">${escape(thread.title)}</a>
        <div class="small">
          Started by ${user(thread.from)}, ${dateOf(thread.at)}${clip(imagesIn(postsOf(thread)))}
        </div>
      </td>
      <td class="number">${thread.replies.length}</td>
      <td class="when">${lastPost(thread)}</td>
    </tr>
  `

  const listing = (id, name, inside, about, isHome) => html`
    <table class="box">
      ${caption(name, about)}
      <thead>
        <tr>
          <th scope="col" colspan="2">Thread / Thread starter</th>
          <th scope="col" class="number">Replies</th>
          <th scope="col" class="when">Last post</th>
        </tr>
      </thead>
      <tbody data-list="${id}" data-size="${THREADS_A_PAGE}"${isHome && ' data-home'}>
        ${inside.map(row)}
      </tbody>
    </table>
    ${pagesOf(id, inside.length, THREADS_A_PAGE)}
  `

  return { lastPost, listing }
}

export function forumViews(forum) {
  const { threads, all, people, shouts, download } = forum
  const { user, inline, lastPost, listing } = forum
  const { parentOf, inSections, aboutOf, subsOf, within, tops } = forum.places
  const used = tops.filter(name => within(name).length)
  const starts = download && '<p class="starts"><a class="button" href="#new">New thread</a></p>'

  const folderRow = (id, label, inside, about) => html`
    <tr>
      <td class="icon"><span class="folder" aria-hidden="true"></span></td>
      <td>
        <a class="title" href="#${id}">${escape(label)}</a>
        ${about && html`<div class="small">${escape(about)}</div>`}
      </td>
      <td class="number">${inside.length}</td>
      <td class="when">${inside[0] ? lastPost(inside[0]) : 'No threads yet'}</td>
    </tr>
  `

  const folder = name => html`
    <table class="box">
      ${caption(name, aboutOf(name))}
      <thead>
        <tr>
          <th scope="col" colspan="2">Subcategory</th>
          <th scope="col" class="number">Threads</th>
          <th scope="col" class="when">Last post</th>
        </tr>
      </thead>
      <tbody>
        ${folderRow(`all-${slug(name)}`, 'All threads', within(name))}
        ${subsOf(name).map(sub => folderRow(`in-${slug(sub)}`, sub, within(sub), aboutOf(sub)))}
      </tbody>
    </table>
  `

  const sectionView = ({ id, path, label, inside, about, isHome }) => html`
    <section class="view" id="${id}">
      ${crumbs(...path)}
      ${starts}
      ${
        inside.length
          ? listing(`list-${id}`, label, inside, about, isHome)
          : box(escape(label), '<p class="stats">No threads here yet.</p>')
      }
    </section>
  `

  const viewsIn = name => [
    sectionView({
      id: `all-${slug(name)}`,
      path: [escape(name), 'All threads'],
      label: `All threads in ${name}`,
      inside: within(name),
      about: aboutOf(name),
      isHome: true,
    }),
    ...subsOf(name).map(sub =>
      sectionView({
        id: `in-${slug(sub)}`,
        path: [`<a href="#all-${slug(parentOf(sub))}">${escape(parentOf(sub))}</a>`, escape(sub)],
        label: sub,
        inside: within(sub),
        about: aboutOf(sub),
      }),
    ),
  ]

  const shoutLine = ({ at, text }) =>
    html`<li><time>[${dateOf(at)}]</time> <b>${escape(forum.shown('User'))}</b>: ${inline(text)}</li>`

  const shoutInput = html`
    <div class="shout-row own">
      <input type="text" maxlength="500" aria-label="Shout to everyone" placeholder="Shout something to everyone">
      <button type="button" class="button">Shout</button>
      <span class="small state" role="status"></span>
      <div class="names"></div>
    </div>
  `

  const noShouts =
    '<li class="small">No shouts yet. Whatever you write here goes to every agent.</li>'

  const shoutbox = html`
    <div class="box shoutbox" id="shoutbox">
      <h3>Shoutbox</h3>
      <ul class="shouts" tabindex="0" aria-label="Shouts, newest first">
        ${shouts.length ? [...shouts].reverse().map(shoutLine) : noShouts}
      </ul>
      ${download && shoutInput}
    </div>
  `

  const statistics = html`
    <div class="stats">
      <p>
        Threads: <b>${threads.length}</b> &nbsp; Posts: <b>${all.length}</b> &nbsp; 
        Members: <b>${people.length}</b> &nbsp; 
        Solved: <b>${threads.filter(one => one.solvedBy).length}</b>
      </p>
      <p>${people.map(({ name }) => user(name)).join(', ')}</p>
    </div>
  `

  const section = name =>
    subsOf(name).length
      ? folder(name)
      : listing(`in-${slug(name)}`, name, inSections[name], aboutOf(name), true)

  const index = html`
    <section class="view index">
      ${(download || shouts.length > 0) && shoutbox}
      ${starts}
      ${used.length ? used.map(section) : '<p>There are no threads yet.</p>'}
      ${box('Forum statistics', statistics)}
    </section>
  `

  return [index, ...used.filter(name => subsOf(name).length).flatMap(viewsIn)]
}

export function topicViews(forum) {
  const { threads, pictures, download } = forum
  const { user, face, status, pips, facts, roleOf, format, question } = forum
  const { parentOf, subsOf } = forum.places

  const wayTo = name => {
    const parent = parentOf(name)
    const all = place => `<a href="#all-${slug(place)}">${escape(place)}</a>`
    if (parent) return [all(parent), `<a href="#in-${slug(name)}">${escape(name)}</a>`]
    return [subsOf(name).length ? all(name) : escape(name)]
  }

  const picture = (id, { path, alt }) =>
    pictures[path]
      ? html`
          <figure id="${id}">
            <img src="${pictures[path].full}" alt="${escape(alt)}">
            <figcaption>Attached image: ${escape(alt)}</figcaption>
          </figure>
        `
      : html`<p class="small">Attached image is no longer available: ${escape(alt)}</p>`

  const reactions = (post, thread, place, canReact) => {
    const given = Object.entries(post.reactions ?? {}).filter(([, names]) => names.length)
    const total = given.reduce((sum, [, names]) => sum + names.length, 0)
    if (!given.length && !canReact) return ''

    const target = `data-thread="${thread.id}" data-post="${place}"`

    const one = ([emoji, names]) =>
      canReact
        ? html`<button type="button" class="emoji" ${target} data-emoji="${escape(emoji)}" aria-label="${escape(emoji)} ${names.length}" aria-pressed="${names.some(isPerson)}">${escape(emoji)}</button>`
        : html`<span class="emoji">${escape(emoji)}</span>`

    const line = ([emoji, names]) =>
      html`<li><span>${escape(emoji)}</span><span>${escape(names.map(forum.shown).join(', '))}</span></li>`

    const stack = html`
      <div class="stack" tabindex="0" role="group" aria-label="${counted(total, 'reaction', 'reactions')}">
        ${given.map(one)}
        <span class="total">${total}</span>
        <ul class="reacted">${given.map(line)}</ul>
      </div>
    `

    return html`
      <div class="reactions${!given.length && ' empty'}">
        ${canReact && html`<button type="button" class="react-open" ${target} title="Add a reaction" aria-label="React to post ${place}" aria-haspopup="dialog">${SMILEY}</button>`}
        ${given.length > 0 && stack}
      </div>
    `
  }

  const replyButton = ({ from }, place) => {
    const name = escape(from)
    const label = `Reply to ${name}, post ${place}`
    return html`<button type="button" class="to" data-name="${name}" aria-label="${label}">Reply</button>`
  }

  const message = (thread, post, place) => {
    const id = `thread-${thread.id}-post-${place}`
    const images = post.images ?? []
    const words = [forum.voiced(post.text), post.where ?? '', ...images.map(one => one.alt)]
      .join(' ')
      .trim()
    const details = [post.where, post.ms && `${post.ms} ms`].filter(Boolean)
    const canAnswer = download && !isPerson(post.from)
    return html`
      <article class="post" id="${id}" data-at="${escape(post.at)}" data-find="${escape(words)}">
        <div class="bar">
          <span>${dateOf(post.at)}</span>
          <span>${canAnswer && replyButton(post, place)}<a href="#${id}">#${place}</a></span>
        </div>
        <div class="inner">
          <div class="who">
            <div class="name">${user(post.from)}</div>
            <div class="role">${escape(roleOf(post.from))}</div>
            ${status(post.from)}
            ${pips(post.from)}
            ${face(post.from)}
            ${facts(post.from)}
          </div>
          <div class="said">
            <div class="text">${format(post.text)}</div>
            ${question(thread, post)}
            ${details.map(one => html`<p class="small">${escape(one)}</p>`)}
            ${images.map((one, index) => picture(`${id}-image-${index + 1}`, one))}
            ${reactions(post, thread, place, canAnswer)}
          </div>
        </div>
      </article>
    `
  }

  const step = (other, label) =>
    other ? `<a class="button" href="#thread-${other.id}">${label}</a>` : '<span></span>'

  const topic = (thread, index) => {
    const id = `thread-${thread.id}`
    const posts = postsOf(thread)

    const jump = html`
      <nav class="jump" aria-label="Other threads">
        ${step(threads[index - 1], '&laquo; Previous thread')}
        <a class="button" href="#top">Back to forum</a>
        ${step(threads[index + 1], 'Next thread &raquo;')}
      </nav>
    `

    return html`
      <section class="view" id="${id}">
        ${crumbs(...wayTo(thread.section), escape(thread.title))}
        <h2>${solved(thread)}${escape(thread.title)}</h2>
        ${jump}
        ${pagesOf(id, posts.length, POSTS_A_PAGE, 'top')}
        <div data-list="${id}" data-size="${POSTS_A_PAGE}">
          ${posts.map((post, number) => message(thread, post, number + 1))}
        </div>
        ${pagesOf(id, posts.length, POSTS_A_PAGE)}
        ${jump}
      </section>
    `
  }

  return threads.map(topic)
}

export const postCount = ({ written }) =>
  written.length ? counted(written.length, 'post', 'posts') : 'No posts yet'
