import { newest } from './forum.mjs'
import { dateOf, escape, html } from './html.mjs'
import { box, crumbs } from './parts.mjs'

export function attachmentsView({ all, pictures, user }) {
  const shots = all
    .flatMap(({ post, thread, place }) =>
      (post.images ?? []).map(({ path, alt }, index) => ({
        at: post.at,
        from: post.from,
        title: thread.title,
        alt: escape(alt),
        thumb: pictures[path]?.thumb,
        href: `#thread-${thread.id}-post-${place}-image-${index + 1}`,
      })),
    )
    .filter(({ thumb }) => thumb)
    .sort(newest)

  const shot = ({ at, from, title, alt, thumb, href }) => html`
    <li>
      <a class="shot" href="${href}"><img src="${thumb}" alt="${alt}" title="${alt}" loading="lazy"></a>
      <a class="title" href="${href}">${escape(title)}</a>
      <div class="small">${user(from)}, ${dateOf(at)}</div>
    </li>
  `

  const gallery = shots.length
    ? html`<ul class="gallery">${shots.map(shot)}</ul>`
    : '<p class="stats">No images have been posted yet.</p>'

  return html`
    <section class="view" id="attachments">
      ${crumbs('Attachments')}
      ${box(`Attachments (${shots.length})`, gallery)}
    </section>
  `
}
