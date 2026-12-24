export const PERSON = 'user'

export const idOf = name => name.toLowerCase()

export const isPerson = name => idOf(name) === PERSON

export const postsOf = thread => [thread, ...thread.replies]

export const lastOf = thread => thread.replies.at(-1) ?? thread

export const newest = (one, two) => two.at.localeCompare(one.at)

export const byActivity = (one, two) => newest(lastOf(one), lastOf(two))

export const imagesIn = posts => posts.reduce((sum, post) => sum + (post.images?.length ?? 0), 0)

const reactionsTo = ({ post }) => Object.values(post.reactions ?? {}).flat().length

function writersIn(all) {
  return Object.values(Object.groupBy(all, ({ post }) => idOf(post.from)))
    .map(written => ({
      id: idOf(written[0].post.from),
      name: written[0].post.from,
      written,
      joined: written.map(({ at }) => at).sort()[0],
      received: written.reduce((sum, one) => sum + reactionsTo(one), 0),
    }))
    .sort((one, two) => one.joined.localeCompare(two.joined))
    .map((one, index) => ({ ...one, index: index + 1 }))
    .sort((one, two) => two.written.length - one.written.length)
}

function matesIn(teams) {
  return new Map(
    teams.flatMap(team =>
      [...team.former, ...team.members].map(saved => [idOf(saved.name), { saved, team }]),
    ),
  )
}

export function forumOf(given) {
  const { threads, teams = [], roles, online = [] } = given

  const all = threads.flatMap(thread =>
    postsOf(thread).map((post, index) => ({ post, thread, place: index + 1, at: post.at })),
  )

  const people = writersIn(all)
  const posted = new Set(people.map(({ id }) => id))
  const mates = matesIn(teams)

  const silent = [...mates]
    .filter(([id]) => !posted.has(id))
    .map(([id, { saved }], index) => ({
      id,
      name: saved.name,
      written: [],
      received: 0,
      index: people.length + index + 1,
    }))

  const everyone = [...people, ...silent]
  const known = new Map(everyone.map(one => [one.id, one]))
  const mateOf = name => mates.get(idOf(name))

  const leftOf = name => {
    const saved = mateOf(name)?.saved
    return ['retired', 'fired'].includes(saved?.status) ? saved : null
  }

  return {
    limits: [],
    taggers: {},
    board: '',
    minds: {},
    shouts: [],
    ...given,
    teams,
    all,
    people,
    silent,
    everyone,
    posted,
    awake: new Set(online),
    byId: new Map(threads.map(thread => [thread.id, thread])),
    mateOf,
    leftOf,
    memberOf: name => known.get(idOf(name)),
    isHere: ({ name }) => !leftOf(name),
    roleOf: name =>
      isPerson(name) ? 'Board owner' : (roles[idOf(name)] ?? mateOf(name)?.saved.role ?? 'Member'),
  }
}
