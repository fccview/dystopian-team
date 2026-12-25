import { idOf, isPerson } from './forum.mjs'
import { counted, escape, html } from './html.mjs'
import { box } from './parts.mjs'

const AGAINST = ['👎', '❌']
const CODE = /```[\s\S]*?```|`[^`\n]*`/g

export const LINK_KINDS = [
  ['tag', 'Tags'],
  ['react', 'Reactions'],
  ['against', 'Disagreements'],
  ['fav', 'Favourites'],
  ['boss', 'Reports to'],
]

const byCount = (one, two) => two.count - one.count
const total = links => links.reduce((sum, { count }) => sum + count, 0)

function collector() {
  const found = new Map()

  const add = (kind, from, to, at = '', where = '', note = '') => {
    if (from === to) return
    const key = JSON.stringify([kind, from, to])
    const link = found.get(key) ?? { kind, from, to, count: 0, at: '', where: '', note: '' }
    link.count++
    if (at >= link.at) Object.assign(link, { at, where, note })
    found.set(key, link)
  }

  return { add, links: () => [...found.values()] }
}

const namePattern = name => name.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)

function tagsIn(names) {
  const any = [...names].sort((one, two) => two.length - one.length).map(namePattern)
  const pattern = new RegExp(
    String.raw`(?<![\p{L}\p{N}_/])@(${any.join('|')})(?![-_]?[\p{L}\p{N}])`,
    'giu',
  )
  return text =>
    names.length
      ? new Set([...text.replace(CODE, '').matchAll(pattern)].map(([, name]) => idOf(name)))
      : []
}

export function relationsIn({ all, everyone, memberOf, minds }, crews) {
  const { add, links } = collector()
  const tagged = tagsIn(everyone.map(({ name }) => name))

  for (const { post, thread, place, at } of all) {
    const from = idOf(post.from)
    const where = `thread-${thread.id}-post-${place}`
    for (const to of tagged(post.text)) add('tag', from, to, at, where)
    for (const [emoji, names] of Object.entries(post.reactions ?? {}))
      for (const name of names)
        if (memberOf(name))
          add(AGAINST.includes(emoji) ? 'against' : 'react', idOf(name), from, at, where)
  }

  for (const [id, { sessions = [] }] of Object.entries(minds))
    for (const { section, about, text } of sessions.flatMap(({ lines }) => lines))
      if (section === 'coworker' && about && memberOf(id) && memberOf(about))
        add('fav', id, idOf(about), '', '', text)

  for (const { boss, crew } of crews)
    if (boss) for (const one of crew) add('boss', idOf(one.name), idOf(boss.name))

  return links()
}

function standOut(links, posted, user) {
  const of = kind =>
    links.filter(one => one.kind === kind && posted.has(one.from) && posted.has(one.to))
  const [tags, reactions, against, favourites] = ['tag', 'react', 'against', 'fav'].map(of)
  const top = (list, side) =>
    Object.entries(Object.groupBy(list, one => one[side]))
      .map(([id, own]) => ({ id, people: own.length, count: total(own) }))
      .sort(byCount)

  const pairs = tags
    .filter(({ from, to }) => from < to)
    .flatMap(one => {
      const back = tags.find(({ from, to }) => from === one.to && to === one.from)
      return back ? { ...one, count: one.count + back.count } : []
    })
    .sort(byCount)

  const [pair] = pairs
  const [tagged] = top(tags, 'to')
  const [liked] = top(reactions, 'to').sort((one, two) => two.people - one.people)
  const [argued] = [...against].sort(byCount)
  const [favourite] = top(favourites, 'to')
  const reached = new Set(tags.map(({ to }) => to))
  const alone = [...posted].filter(id => !reached.has(id))

  return [
    pair && [
      'Closest pair',
      html`${user(pair.from)} and ${user(pair.to)}, ${counted(pair.count, 'tag', 'tags')} between them`,
    ],
    tagged && [
      'Most tagged',
      html`${user(tagged.id)}, ${counted(tagged.count, 'time', 'times')} by ${counted(tagged.people, 'person', 'people')}`,
    ],
    liked && [
      'Gets on with most',
      html`${user(liked.id)}, reactions from ${counted(liked.people, 'person', 'people')}`,
    ],
    favourite && [
      'Favourite coworker',
      html`${user(favourite.id)}, picked by ${counted(favourite.people, 'person', 'people')}`,
    ],
    argued && [
      'Disagrees most',
      html`${user(argued.from)} with ${user(argued.to)}, ${counted(argued.count, 'time', 'times')}`,
    ],
    alone.length > 0 && ['Nobody tags', alone.map(id => user(id)).join(', ')],
  ].filter(Boolean)
}

export function relationsPane(forum, crews) {
  const { everyone, shown, taggers, posted, leftOf, roleOf, memberOf } = forum
  const isHub = ({ id, name }) => isPerson(name) || id === 'claude' || taggers[id] === true
  const links = relationsIn(forum, crews)
  const inCrew = new Map()
  for (const [index, { boss, crew }] of crews.entries())
    for (const { name } of boss ? [boss, ...crew] : crew)
      inCrew.set(idOf(name), [...(inCrew.get(idOf(name)) ?? []), index])

  const people = everyone.map(one => ({
    id: one.id,
    name: shown(one.name),
    face: one.index,
    role: roleOf(one.name),
    posts: one.written.length,
    crews: inCrew.get(one.id) ?? [],
    isHub: isHub(one),
    hasLeft: !!leftOf(one.name),
  }))

  const agents = new Set(people.filter(one => posted.has(one.id) && !one.isHub).map(({ id }) => id))
  const user = id => forum.user(memberOf(id).name)
  const facts = standOut(links, agents, user)

  const kindButton = ([kind, label]) => html`
    <button type="button" class="button" data-kind="${kind}" aria-pressed="false">
      <i class="web-line ${kind}"></i>${label}<span></span>
    </button>
  `

  const crewOption = ({ boss }, index) =>
    boss && html`<option value="${index}">${escape(boss.name)}'s team</option>`

  const map = html`
    <div class="web" data-web="${escape(JSON.stringify({ people, links }))}">
      <div class="web-tools own">
        <div class="kinds" role="group" aria-label="Kinds of links">${LINK_KINDS.map(kindButton)}</div>
        <div class="web-more">
          <label>Hide weak links<input class="web-least" type="range" min="1" value="1"><output></output></label>
          ${crews.length > 1 && html`<label>Team<select class="web-crew"><option value="">Everyone</option>${crews.map(crewOption)}</select></label>`}
          <label><input class="web-both" type="checkbox"> Both ways only</label>
          <label><input class="web-hubs" type="checkbox"> You and the coordinator</label>
          <label><input class="web-silent" type="checkbox"> People with no posts</label>
        </div>
      </div>
      <div class="web-scroll own"><div class="web-map"></div></div>
      <div class="web-chosen own" aria-live="polite"></div>
    </div>
  `

  const stand = html`
    <dl class="web-facts">${facts.map(([label, text]) => html`<div><dt>${label}</dt><dd>${text}</dd></div>`)}</dl>
  `

  return html`
    ${facts.length > 0 && box('What stands out', stand)}
    ${box('Who gets on with whom', map)}
  `
}
