import { byActivity, idOf, imagesIn, newest } from './forum.mjs'
import { brief, dateOf, dayOf, escape, html } from './html.mjs'
import { box, clip, crumbs, pagesOf } from './parts.mjs'
import { slug } from './people.mjs'
import { bossIn, reportsIn, unledIn, worksOn } from './teams.mjs'

const REPLIES_A_PAGE = 20
const NO_TEAM = { rows: '', about: '', bio: '', crews: '' }

const fact = ([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`

const extra = (label, value) => `<dt class="more">${label}</dt><dd class="more">${value}</dd>`

function historyOf(name, { promotions = [], absences = [] }, team) {
  const ratings = team.runs.flatMap(({ startedAt, members = {} }) =>
    Object.entries(members)
      .filter(([who, { rating }]) => idOf(who) === idOf(name) && Number.isFinite(rating))
      .map(([, { rating, note }]) => ({ rating, note, startedAt })),
  )

  return [
    ...promotions.map(
      ({ at, from, to, reason }) =>
        `${dayOf(at)}: promoted from ${escape(from)} to ${escape(to)}. ${escape(reason)}`,
    ),
    ...absences.map(({ status, at, reason, backAt }) => {
      const why = reason ? `. ${escape(reason)}` : ''
      return `${dayOf(at)}: ${escape(status)}${why}. Back since ${dayOf(backAt)}`
    }),
    ...ratings.map(
      ({ rating, note, startedAt }) =>
        `${dayOf(startedAt)}: rated ${rating} out of 5. ${escape(note ?? '')}`,
    ),
  ]
}

export function profileViews(forum) {
  const { threads, everyone, taggers, pictures, download, mateOf, leftOf, roleOf } = forum
  const { user, face, status, pips, blocks, listing } = forum
  const { crewLink, leaving, returning, cards, mindPanes } = forum

  const colleaguesOf = (saved, team, boss, reports) => {
    if (leftOf(saved.name) || (!boss && reports.length)) return []
    const group = boss ? reportsIn(team, boss) : unledIn(team)
    return group.filter(one => one !== saved)
  }

  const teamInfo = name => {
    const { saved, team } = mateOf(name) ?? {}
    if (!team) return NO_TEAM
    const { character, level, speciality, replaces } = saved
    const gone = leftOf(name)
    const boss = bossIn(team, saved)
    const reports = reportsIn(team, saved)
    const colleagues = colleaguesOf(saved, team, boss, reports)
    const history = historyOf(name, saved, team)
    const isOwnLevel = level && idOf(level) !== idOf(roleOf(name))

    const rows = [
      [
        'Team:',
        `${boss ? `${crewLink(team, boss)}, ` : ''}<a href="#teams">${escape(team.name)}</a>`,
      ],
      ['Left:', gone?.leftAt && dateOf(gone.leftAt)],
      ['Reason:', gone?.leftReason && escape(gone.leftReason)],
      ['Replaced by:', gone?.replacedBy && user(gone.replacedBy)],
      ['Took over from:', replaces && user(replaces)],
      ['Reports to:', !gone && boss && user(boss.name)],
      ['Leads:', reports.length && `${crewLink(team, saved)} (${reports.length})`],
      ['Speciality:', speciality && escape(speciality)],
      ['Level:', isOwnLevel && escape(level)],
      ['Model:', escape(worksOn(saved))],
    ]

    const place = boss ? ` in ${escape(boss.name)}'s team` : ''
    return {
      rows: rows.filter(([, value]) => value).map(fact),
      bio: character && html`<p class="bio">${escape(brief(character))}</p>`,
      about: [
        character &&
          box(`About ${escape(name)}`, html`<div class="stats text">${blocks(character)}</div>`),
        history.length > 0 &&
          box(
            'History',
            html`<div class="stats"><ul>${history.map(line => `<li>${line}</li>`)}</ul></div>`,
          ),
      ],
      crews: [
        reports.length > 0 && box(`${escape(name)}'s team (${reports.length})`, cards(reports)),
        colleagues.length > 0 &&
          box(`Colleagues${place} (${colleagues.length})`, cards(colleagues)),
      ],
    }
  }

  const permitOf = ({ id, name }) => {
    const isTagger = id in taggers
    const canChange = download && !taggers[id] && !leftOf(name)
    const data = `data-name="${escape(name)}" data-allow="${isTagger ? '' : 'yes'}"`
    const label = isTagger ? 'Take away' : 'Allow'

    const button = canChange
      ? ` <button type="button" class="button permit" ${data}>${label}</button>`
      : ''

    return extra('Can tag @everyone:', `${isTagger ? 'Yes' : 'No'}${button}`)
  }

  const thumbs = ({ images = [] }, href) => {
    const kept = images.filter(({ path }) => pictures[path])

    const thumb = ({ path, alt }) =>
      html`<a href="${href}"><img src="${pictures[path].thumb}" alt="${escape(alt)}"></a>`

    return images.length > 0 && html`<div class="thumbs">${kept.map(thumb)}</div>`
  }

  const replyRow = ({ post, thread, place }) => {
    const href = `#thread-${thread.id}-post-${place}`
    return html`
      <tr>
        <td>
          <a class="title" href="${href}">${escape(thread.title)}</a>${clip(imagesIn([post]))}
          <div class="small">${escape(brief(post.text))}</div>
          ${thumbs(post, href)}
        </td>
        <td class="when">${dateOf(post.at)}</td>
      </tr>
    `
  }

  const repliesTable = (name, replies) => {
    const id = `replies-${slug(name)}`
    return html`
      <table class="box">
        <caption>Replies by ${escape(name)} (${replies.length})</caption>
        <thead>
          <tr><th scope="col">Post</th><th scope="col" class="when">Date</th></tr>
        </thead>
        <tbody data-list="${id}" data-size="${REPLIES_A_PAGE}">${replies.map(replyRow)}</tbody>
      </table>
      ${pagesOf(id, replies.length, REPLIES_A_PAGE)}
    `
  }

  const paneButton = ([label, count], index) => html`
    <button type="button" class="button" data-pane="${label}" aria-pressed="${index === 0 ? 'true' : 'false'}">
      ${label}${count > 0 && ` (${count})`}
    </button>
  `

  const paneRow = panes => html`
    <div class="panes" role="group" aria-label="Parts of the profile">${panes.map(paneButton)}</div>
  `

  const profile = one => {
    const { id, name, written, joined, received } = one
    const { rows, about, bio, crews } = teamInfo(name)
    const started = threads.filter(thread => idOf(thread.from) === id).sort(byActivity)
    const replies = written.filter(({ place }) => place > 1).sort(newest)
    const hasPosts = written.length > 0
    const startedList = () => listing(`by-${slug(name)}`, `Threads started by ${name}`, started)

    const panes = [
      ['About', 0, html`${about}`],
      ...mindPanes(one),
      ['Team', 0, html`${crews}`],
      ['Threads', started.length, started.length > 0 && startedList()],
      ['Replies', replies.length, replies.length > 0 && repliesTable(name, replies)],
    ].filter(([, , inside]) => inside)

    const dates = hasPosts && [
      extra('Join date:', dateOf(joined)),
      fact(['Last post:', dateOf([...written].sort(newest)[0].at)]),
    ]

    const change = leftOf(name) ? returning(name) : mateOf(name) && leaving(name, 'button')
    return html`
      <section class="view" id="member-${slug(name)}">
        ${crumbs('<a href="#members">Members</a>', escape(name))}
        <div class="box">
          <h3>Member profile</h3>
          <div class="profile">
            ${face(name)}
            <div>
              <h2>${escape(name)}</h2>
              <div class="role">${escape(roleOf(name))}</div>
              ${status(name)}
              ${hasPosts && pips(name)}
              ${bio}
              <dl>
                ${rows}
                ${dates}
                ${extra('Threads started:', started.length)}
                ${fact(['Total posts:', written.length])}
                ${extra('Reactions received:', received)}
                ${extra('Images posted:', imagesIn(written.map(({ post }) => post)))}
                ${permitOf(one)}
              </dl>
              ${mateOf(name) && html`<p class="more">${change}</p>`}
            </div>
          </div>
        </div>
        ${panes.length > 1 && paneRow(panes)}
        ${panes.map(([label, , inside]) => html`<div class="pane" data-pane="${label}">${inside}</div>`)}
      </section>
    `
  }

  return everyone.map(profile)
}
