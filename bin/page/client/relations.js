const WEB_WIDE = 1000
const WEB_HIGH = 640
const WEB_BENDS = { tag: 0.13, react: -0.17, against: 0.3, fav: 0.23, boss: 0.05 }
const WEB_ONE_WAY = ['against', 'fav', 'boss']
const WEB_COUNTED = ['tag', 'react']
const WEB_PULL = { tag: 1, react: 0.6, against: 0.4, fav: 3, boss: 2 }
const WEB_LINES_EACH = 1.5

const webPick = { kinds: null, least: 0, chosen: '', over: '', spots: null }

const svg = (tag, given, inside = []) => {
  const one = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [name, value] of Object.entries(given)) one.setAttribute(name, value)
  one.append(...inside)
  return one
}

const webPairs = links => {
  const pairs = new Map()

  for (const one of links) {
    const isOneWay = WEB_ONE_WAY.includes(one.kind)
    const [a, b] = isOneWay ? [one.from, one.to] : [one.from, one.to].sort()
    const key = JSON.stringify([one.kind, a, b])
    const pair = pairs.get(key) || { kind: one.kind, from: a, to: b, there: 0, back: 0 }
    if (one.from === a) pair.there += one.count
    else pair.back += one.count
    pairs.set(key, pair)
  }

  for (const pair of pairs.values()) {
    pair.count = pair.there + pair.back
    pair.isMutual = WEB_ONE_WAY.includes(pair.kind)
      ? pairs.has(JSON.stringify([pair.kind, pair.to, pair.from]))
      : pair.there > 0 && pair.back > 0
  }

  return [...pairs.values()]
}

const webSize = ({ posts }, most) => 17 + 13 * Math.sqrt(posts / Math.max(1, most))

const webFar = ({ x, y }) =>
  Math.hypot((x - WEB_WIDE / 2) / (WEB_WIDE / 2 - 55), (y - WEB_HIGH / 2) / (WEB_HIGH / 2 - 52))

const webInside = spot => {
  const far = webFar(spot)
  if (far <= 1) return
  spot.x = WEB_WIDE / 2 + (spot.x - WEB_WIDE / 2) / far
  spot.y = WEB_HIGH / 2 + (spot.y - WEB_HIGH / 2) / far
}

const webSpread = all => {
  const middle = side => {
    const values = all.map(one => one[side])
    return (Math.min(...values) + Math.max(...values)) / 2
  }
  const x = middle('x')
  const y = middle('y')
  for (const one of all) {
    one.x += WEB_WIDE / 2 - x
    one.y += WEB_HIGH / 2 - y
  }
  const zoom = side => {
    const half = side === 'x' ? WEB_WIDE / 2 : WEB_HIGH / 2
    const far = Math.max(1, ...all.map(one => Math.abs(one[side] - half)))
    return Math.min(2.2, (half - (side === 'x' ? 150 : 75)) / far)
  }
  const wide = zoom('x')
  const high = zoom('y')
  for (const one of all) {
    one.x = WEB_WIDE / 2 + (one.x - WEB_WIDE / 2) * wide
    one.y = WEB_HIGH / 2 + (one.y - WEB_HIGH / 2) * high
    webInside(one)
  }
}

const webApart = (all, steps) => {
  for (let step = 0; step < steps; step++)
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const x = all[i].x - all[j].x || 0.1
        const y = all[i].y - all[j].y || 0.1
        const near = Math.hypot(x / 96, y / 88)
        if (near >= 1) continue
        const push = ((1 - near) / Math.max(near, 0.1)) * 0.25
        all[i].x += x * push
        all[j].x -= x * push
        all[i].y += y * push
        all[j].y -= y * push
        webInside(all[i])
        webInside(all[j])
      }
}

const webEdge = taken => {
  let best = null
  for (let turn = 0; turn < 48; turn++) {
    const angle = (turn / 48) * Math.PI * 2
    const spot = {
      x: WEB_WIDE / 2 + Math.cos(angle) * (WEB_WIDE / 2 - 55),
      y: WEB_HIGH / 2 + Math.sin(angle) * (WEB_HIGH / 2 - 52),
    }
    const room = Math.min(...taken.map(one => Math.hypot(one.x - spot.x, one.y - spot.y)), 9999)
    if (!best || room > best.room + 1) best = { ...spot, room }
  }
  return best
}

const webLayout = (people, pairs) => {
  const pulls = new Map()
  const known = new Set(people.map(({ id }) => id))
  const strength = new Map(people.map(({ id }) => [id, 0]))

  for (const { kind, from, to, count } of pairs) {
    if (!known.has(from) || !known.has(to)) continue
    const key = [from, to].sort().join('\n')
    const pull = WEB_PULL[kind] * Math.log2(1 + count)
    pulls.set(key, (pulls.get(key) || 0) + pull)
    for (const id of [from, to]) strength.set(id, strength.get(id) + pull)
  }

  const usual = [...strength.values()].sort((one, two) => two - one)[Math.floor(people.length / 3)]
  const isLoner = ({ id }) => strength.get(id) < (usual ?? 0) * 0.2
  const inOrder = people
    .filter(one => !isLoner(one))
    .sort(
      (one, two) => (one.crews[0] ?? 99) - (two.crews[0] ?? 99) || (one.name < two.name ? -1 : 1),
    )

  const spots = new Map(
    inOrder.map(({ id }, index) => {
      const angle = (index / inOrder.length) * Math.PI * 2
      const far = index % 2 ? 0.55 : 0.85
      return [
        id,
        {
          x: WEB_WIDE / 2 + Math.cos(angle) * far * 420,
          y: WEB_HIGH / 2 + Math.sin(angle) * far * 250,
        },
      ]
    }),
  )

  const all = [...spots.values()]
  const strongest = Math.max(1, ...pulls.values())
  const ideal = Math.sqrt((WEB_WIDE * WEB_HIGH * 0.62) / Math.max(1, all.length))

  for (let step = 0; step < 420; step++) {
    const heat = 26 * (1 - step / 420) + 1
    for (const one of all) one.dx = one.dy = 0

    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const x = all[i].x - all[j].x || 0.01
        const y = all[i].y - all[j].y || 0.01
        const push = (ideal * ideal) / (x * x + y * y)
        all[i].dx += x * push
        all[i].dy += y * push
        all[j].dx -= x * push
        all[j].dy -= y * push
      }

    for (const [key, pull] of pulls) {
      const [one, two] = key.split('\n').map(id => spots.get(id))
      if (!one || !two) continue
      const x = one.x - two.x
      const y = one.y - two.y
      const force = ((pull / strongest) ** 1.6 * Math.hypot(x, y)) / ideal
      one.dx -= x * force
      one.dy -= y * force
      two.dx += x * force
      two.dy += y * force
    }

    for (const one of all) {
      one.dx += (WEB_WIDE / 2 - one.x) * 0.05
      one.dy += (WEB_HIGH / 2 - one.y) * 0.09
      const far = Math.hypot(one.dx, one.dy) || 1
      one.x += (one.dx / far) * Math.min(far, heat)
      one.y += (one.dy / far) * Math.min(far, heat)
    }
  }

  if (all.length > 1) webSpread(all)
  webApart(all, 120)
  for (const { id } of people.filter(isLoner)) {
    const spot = webEdge([...spots.values()])
    spots.set(id, spot)
  }
  webApart([...spots.values()], 80)
  return spots
}

const webBrain = () => {
  const bumps = (from, to, count, deep) => {
    const points = []
    for (let i = 0; i <= count * 16; i++) {
      const angle = from + ((to - from) * i) / (count * 16)
      const swell = 1 + deep * Math.abs(Math.sin((i / 16) * Math.PI))
      const x = WEB_WIDE / 2 + Math.cos(angle) * 478 * swell
      const y = WEB_HIGH / 2 + Math.sin(angle) * 298 * swell
      points.push(`${x.toFixed(1)} ${y.toFixed(1)}`)
    }
    return `M${points.join('L')}`
  }

  const middle = []
  for (let i = 0; i <= 40; i++)
    middle.push(`${(26 + i * 23.7).toFixed(1)} ${(320 + Math.sin(i * 0.9) * 9).toFixed(1)}`)

  const fold = (x, y, turn, size) => {
    const points = []
    for (let i = 0; i <= 24; i++) {
      const along = (i / 24 - 0.5) * size
      const wave = Math.sin((i / 24) * Math.PI * 3) * size * 0.16
      points.push(
        `${(x + along * Math.cos(turn) - wave * Math.sin(turn)).toFixed(1)} ${(y + along * Math.sin(turn) + wave * Math.cos(turn)).toFixed(1)}`,
      )
    }
    return `M${points.join('L')}`
  }

  const folds = [
    [190, 190, -0.9, 170],
    [340, 130, 0.5, 190],
    [470, 210, -0.7, 170],
    [620, 130, 0.6, 180],
    [760, 215, -0.6, 190],
    [860, 200, 1.1, 120],
  ].flatMap(([x, y, turn, size]) => [fold(x, y, turn, size), fold(x, WEB_HIGH - y, -turn, size)])

  return svg('path', {
    class: 'web-brain',
    d: [bumps(0, Math.PI * 2, 22, 0.045) + 'Z', `M${middle.join('L')}`, ...folds].join(''),
  })
}

const webCurve = ({ kind, from, to }, spots, sizes) => {
  const a = spots.get(from)
  const b = spots.get(to)
  const bend = WEB_BENDS[kind]
  const cx = (a.x + b.x) / 2 - (b.y - a.y) * bend
  const cy = (a.y + b.y) / 2 + (b.x - a.x) * bend
  const isArrow = WEB_ONE_WAY.includes(kind)

  const cut = (spot, size) => {
    const far = Math.hypot(cx - spot.x, cy - spot.y) || 1
    const isBelow = isArrow && (cy - spot.y) / far > 0.5
    const away = size + (isBelow ? 17 : 0)
    return [spot.x + ((cx - spot.x) / far) * away, spot.y + ((cy - spot.y) / far) * away]
  }

  const [sx, sy] = cut(a, sizes.get(from))
  const [ex, ey] = cut(b, sizes.get(to) + (isArrow ? 9 : 0))
  return `M${[sx, sy, cx, cy, ex, ey].map(one => one.toFixed(1)).join(' ')}`.replace(
    /^M(\S+ \S+) /,
    'M$1Q',
  )
}

const webSay = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

const webTitle = ({ kind, from, to, there, back, count }, nameOf) => {
  const [a, b] = [nameOf(from), nameOf(to)]
  if (kind === 'fav') return `${b} is a favourite coworker of ${a}`
  if (kind === 'boss') return `${a} reports to ${b}`
  if (kind === 'against') return `${a} disagreed with ${b}, ${webSay(count, 'time')}`
  const what = kind === 'tag' ? 'tagged' : 'reacted to'
  return `${a} ${what} ${b} ${webSay(there, 'time')}, ${b} ${what} ${a} ${webSay(back, 'time')}`
}

const webHeat = root => {
  const near = webPick.over || webPick.chosen
  const map = root.querySelector('.web-map')
  map.classList.toggle('focused', !!near)
  const close = new Set([near])

  for (const line of map.querySelectorAll('g[data-from]')) {
    const { from, to } = line.dataset
    const isNear = from === near || to === near
    line.classList.toggle('near', isNear)
    if (isNear) close.add(from).add(to)
  }

  for (const one of map.querySelectorAll('.web-one')) {
    one.classList.toggle('near', close.has(one.dataset.id))
    one.setAttribute('aria-pressed', String(one.dataset.id === webPick.chosen))
  }
}

const webDetails = (root, { people, links }) => {
  const target = root.querySelector('.web-chosen')
  const chosen = people.find(({ id }) => id === webPick.chosen)

  if (!chosen) {
    target.replaceChildren(
      make('p', 'small', 'Click someone to see who they talk to. Thicker lines mean more contact.'),
    )
    return
  }

  const linkTo = (address, text, kind = '') => {
    const link = make('a', kind, text)
    link.href = `#${address}`
    return link
  }
  const profileOf = ({ face, name }) => {
    const link = document.querySelector(`#members .face-${face} + b a`)
    return link ? linkTo(link.hash.slice(1), name, 'user') : make('b', '', name)
  }

  const rows = people
    .filter(({ id }) => id !== chosen.id)
    .map(other => {
      const own = links.filter(
        ({ from, to }) =>
          (from === chosen.id && to === other.id) || (to === chosen.id && from === other.id),
      )
      const of = (kind, isOut) =>
        own.find(one => one.kind === kind && (one.from === chosen.id) === isOut)
      const latest = own
        .filter(({ where }) => where)
        .sort((one, two) => (one.at < two.at ? 1 : -1))[0]
      const notes = [
        of('fav', true) && `Favourite: "${of('fav', true).note}"`,
        of('fav', false) && `Has ${chosen.name} as a favourite: "${of('fav', false).note}"`,
        of('against', true) &&
          `${chosen.name} disagreed ${webSay(of('against', true).count, 'time')}`,
        of('against', false) &&
          `Disagreed with ${chosen.name} ${webSay(of('against', false).count, 'time')}`,
        of('boss', true) && `${chosen.name} reports to them`,
        of('boss', false) && `Reports to ${chosen.name}`,
      ].filter(Boolean)
      return {
        other,
        latest,
        notes,
        counts: ['tag', 'react'].flatMap(kind =>
          [true, false].map(isOut => of(kind, isOut)?.count || 0),
        ),
      }
    })
    .filter(({ latest, notes }) => latest || notes.length)
    .sort(
      (one, two) =>
        two.counts.reduce((sum, count) => sum + count) -
        one.counts.reduce((sum, count) => sum + count),
    )

  const cell = (tag, kind, inside) => {
    const one = make(tag, kind)
    one.append(inside)
    return one
  }
  const rowOf = (...cells) => {
    const row = make('tr')
    row.append(...cells)
    return row
  }

  const title = make('h4')
  title.append(profileOf(chosen), `, ${chosen.role}, ${webSay(chosen.posts, 'post')}`)
  const close = make('button', 'button web-close', 'Close')
  close.type = 'button'
  const top = make('div', 'web-top')
  top.append(title, close)

  const table = make('table')
  const head = make('thead')
  const body = make('tbody')
  head.append(
    rowOf(
      ...[
        'With',
        'Tagged them',
        'Tagged by them',
        'Reacted to them',
        'Reactions from them',
        'Also',
        'Latest',
      ].map((text, index) => cell('th', index > 0 && index < 5 ? 'number' : '', text)),
    ),
  )
  body.append(
    ...rows.map(({ other, counts, notes, latest }) =>
      rowOf(
        cell('td', '', profileOf(other)),
        ...counts.map(count => cell('td', 'number', count || '-')),
        cell('td', 'small', notes.join('. ')),
        cell('td', '', latest ? linkTo(latest.where, 'See post') : ''),
      ),
    ),
  )
  table.append(head, body)
  const grid = make('div', 'grid')
  grid.append(table)
  target.replaceChildren(
    top,
    rows.length ? grid : make('p', 'small', 'No contact with anybody yet.'),
  )
}

const webDraw = root => {
  const data = JSON.parse(root.dataset.web)
  const isPicked = !!webPick.kinds
  webPick.kinds ??= new Set([data.links.some(({ kind }) => kind === 'fav') ? 'fav' : 'tag'])
  const tool = name => root.querySelector(`.web-${name}`)
  const crew = tool('crew')?.value ?? ''
  const isShown = one =>
    (one.posts > 0 || tool('silent').checked) &&
    (!one.isHub || tool('hubs').checked) &&
    (!crew || one.crews.includes(Number(crew)))
  const inLayout = data.people.filter(
    one => (one.posts > 0 || tool('silent').checked) && (!one.isHub || tool('hubs').checked),
  )
  const shown = data.people.filter(isShown)
  const ids = new Set(shown.map(({ id }) => id))
  const known = new Set(inLayout.map(({ id }) => id))
  const every = webPairs(data.links).filter(({ from, to }) => known.has(from) && known.has(to))
  const nameOf = id => data.people.find(one => one.id === id).name

  const key = [...known].sort().join('\n')
  if (webPick.spots?.key !== key) webPick.spots = { key, at: webLayout(inLayout, every) }
  const spots = webPick.spots.at

  const pairs = every.filter(({ from, to }) => ids.has(from) && ids.has(to))
  const amounts = pairs
    .filter(({ kind }) => WEB_COUNTED.includes(kind) && webPick.kinds.has(kind))
    .map(({ count }) => count)
    .sort((one, two) => two - one)
  const usual =
    amounts[Math.floor(shown.filter(({ posts }) => posts > 0).length * WEB_LINES_EACH)] ?? 0
  const strongest = Math.max(1, amounts[0] ?? 1)
  const least = Math.min(webPick.least || usual + 1, strongest)
  const slider = tool('least')
  slider.max = strongest
  slider.value = least
  slider.disabled = amounts.length === 0
  slider.parentNode.querySelector('output').textContent =
    least > 1 ? `${least} or more` : 'All shown'

  for (const button of root.querySelectorAll('[data-kind]')) {
    const { kind } = button.dataset
    const count = pairs.filter(one => one.kind === kind).length
    button.querySelector('span').textContent = ` (${count})`
    button.disabled = count === 0
    button.setAttribute('aria-pressed', String(webPick.kinds.has(kind)))
  }

  const lines = pairs.filter(
    ({ kind, count, isMutual }) =>
      webPick.kinds.has(kind) &&
      (!WEB_COUNTED.includes(kind) || count >= least) &&
      (!tool('both').checked || isMutual || kind === 'boss'),
  )
  const linked = new Set(lines.flatMap(({ from, to }) => [from, to]))
  const most = Math.max(...shown.map(({ posts }) => posts), 1)
  const sizes = new Map(shown.map(one => [one.id, webSize(one, most)]))

  const drawLine = pair => {
    const d = webCurve(pair, spots, sizes)
    const isCounted = WEB_COUNTED.includes(pair.kind)
    const share = pair.count / strongest
    const width = isCounted ? 1.2 + 5.5 * Math.sqrt(share) : 2.2
    const title = svg('title', {})
    title.textContent = webTitle(pair, nameOf)
    return svg('g', { 'data-from': pair.from, 'data-to': pair.to }, [
      svg('path', {
        class: `web-link ${pair.kind}`,
        d,
        'stroke-width': width.toFixed(1),
        ...(isCounted ? {} : { 'marker-end': `url(#web-arrow-${pair.kind})` }),
      }),
      svg('path', { class: 'web-hit', d }, [title]),
    ])
  }

  const arrows = WEB_ONE_WAY.map(kind =>
    svg(
      'marker',
      {
        id: `web-arrow-${kind}`,
        viewBox: '0 0 10 10',
        refX: 2,
        refY: 5,
        markerWidth: 10,
        markerHeight: 10,
        markerUnits: 'userSpaceOnUse',
        orient: 'auto',
      },
      [svg('path', { class: `web-arrow ${kind}`, d: 'M0 0 10 5 0 10z' })],
    ),
  )

  const picture = svg('svg', { viewBox: `0 0 ${WEB_WIDE} ${WEB_HIGH}`, 'aria-hidden': 'true' }, [
    svg('defs', {}, arrows),
    webBrain(),
    ...lines.sort((one, two) => one.count - two.count).map(drawLine),
  ])

  const map = tool('map')
  const old = new Map([...map.querySelectorAll('.web-one')].map(one => [one.dataset.id, one]))
  if (map.querySelector('svg')) map.querySelector('svg').replaceWith(picture)
  else map.append(picture)

  for (const one of shown) {
    const button = old.get(one.id) || make('button', 'web-one')
    if (!old.has(one.id)) {
      button.type = 'button'
      button.dataset.id = one.id
      button.append(make('span'), make('b', '', one.name))
    }
    old.delete(one.id)
    const { x, y } = spots.get(one.id)
    button.firstChild.className = `face face-${one.face}`
    button.title = `${one.role}, ${webSay(one.posts, 'post')}`
    button.classList.toggle('gone', one.hasLeft)
    button.classList.toggle('alone', !linked.has(one.id))
    button.style.left = `${(x / WEB_WIDE) * 100}%`
    button.style.top = `${(y / WEB_HIGH) * 100}%`
    button.style.setProperty('--size', `${(sizes.get(one.id) * 200) / WEB_WIDE}cqw`)
    if (!button.isConnected) map.append(button)
  }
  for (const one of old.values()) one.remove()

  if (!ids.has(webPick.chosen)) webPick.chosen = ''
  webDetails(root, data)
  webHeat(root)
  if (!isPicked) webPick.kinds = null
}

const drawWeb = () => {
  const root = document.querySelector('.web')
  if (root) webDraw(root)
}

const webAt = event => event.target.closest?.('.web-one')?.dataset.id ?? ''

document.addEventListener('click', event => {
  const root = event.target.closest('.web')
  if (!root) return
  const kind = event.target.closest('[data-kind]')?.dataset.kind

  if (kind) {
    webPick.kinds = new Set(
      [...root.querySelectorAll('[data-kind]')]
        .filter(
          one => (one.dataset.kind === kind) !== (one.getAttribute('aria-pressed') === 'true'),
        )
        .map(one => one.dataset.kind),
    )
    webPick.least = 0
    return webDraw(root)
  }

  const id = webAt(event)
  if (!id && !event.target.closest('.web-close, .web-map')) return
  webPick.chosen = id === webPick.chosen ? '' : id
  webDraw(root)
})

document.addEventListener('input', event => {
  const root = event.target.closest('.web')
  if (!root) return
  if (event.target.matches('.web-least')) webPick.least = Number(event.target.value)
  webDraw(root)
})

for (const name of ['mouseover', 'focusin'])
  document.addEventListener(name, event => {
    const root = document.querySelector('.web')
    const over = webAt(event)
    if (!root || over === webPick.over) return
    webPick.over = over
    webHeat(root)
  })

drawWeb()
