const LIMIT = 300
const PREFIX = '#search='

const box = document.querySelector('.find input')
const found = document.querySelector('#found')

document.body.classList.add('scripted')

const termsOf = text =>
  [...text.matchAll(/"([^"]+)"|(\S+)/g)]
    .map(match => (match[1] || match[2]).replaceAll('"', '').toLowerCase().trim())
    .filter(Boolean)

const has = (text, terms) => terms.every(term => text.includes(term))

const make = (tag, kind, text) => {
  const one = document.createElement(tag)
  if (kind) one.className = kind
  if (text) one.textContent = text
  return one
}

const patternOf = terms =>
  new RegExp(`(${terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')

const marked = (target, text, terms) => {
  text
    .split(patternOf(terms))
    .forEach((part, index) => target.append(index % 2 ? make('mark', '', part) : part))
  return target
}

const around = (text, terms) => {
  const flat = text.replace(/\s+/g, ' ')
  const low = flat.toLowerCase()
  const at = Math.min(...terms.map(term => low.indexOf(term)).filter(place => place >= 0))
  const from = Math.max(0, at === Infinity ? 0 : at - 90)

  return (
    (from ? '...' : '') + flat.slice(from, from + 280) + (from + 280 < flat.length ? '...' : '')
  )
}

let posts
let threads
let members

const rowsOf = selector =>
  [...document.querySelectorAll(selector)].map(node => ({
    node,
    text: node.dataset.find.toLowerCase(),
  }))

const collect = () => {
  posts = [...document.querySelectorAll('.post')]
    .map(node => ({
      id: node.id,
      when: node.querySelector('.bar span').textContent,
      at: node.dataset.at,
      from: node.querySelector('.name').textContent,
      face: node.querySelector('.who .face').className,
      images: node.querySelectorAll('figure').length,
      title: node.closest('.view').querySelector('h2').textContent.trim(),
      text: node.dataset.find,
    }))
    .sort((one, two) => two.at.localeCompare(one.at))
  threads = rowsOf('[data-home]>tr[data-find]')
  members = rowsOf('#members tr[data-find]')
}

collect()

const fill = (id, rows, total) => {
  const table = found.querySelector(id)
  table.hidden = !rows.length
  table.tBodies[0].replaceChildren(...rows)
  table.caption.textContent = `${table.dataset.name} (${total})`
}

const copies = (rows, terms) =>
  rows
    .filter(row => has(row.text, terms))
    .map(row => {
      const copy = row.node.cloneNode(true)
      copy.hidden = false
      const title = copy.querySelector('.title,b a')
      marked(title, title.textContent, terms)
      title.firstChild && title.childNodes[0].nodeType === 3 && title.childNodes[0].remove()
      return copy
    })

const line = (post, terms) => {
  const row = make('tr')
  const cell = make('td')
  const flex = make('div', 'row top-row')
  const body = make('div')
  const link = marked(make('a', 'title'), post.title, terms)
  const about = make('div', 'small', `${post.from}, ${post.when}`)

  link.href = `#${post.id}`
  if (post.images)
    about.append(
      ' ',
      make('span', 'clip', post.images + (post.images === 1 ? ' image' : ' images')),
    )
  body.append(link, about, marked(make('div', 'snippet'), around(post.text, terms), terms))
  flex.append(make('span', post.face), body)
  cell.append(flex)
  row.append(cell)
  return row
}

const numberIn = text => /^#(\d+)$/.exec(text.trim())?.[1]

const threadsFor = wanted => {
  const all = threads.map(({ node, text }) => {
    const link = node.querySelector('.title')
    return { node, text, id: link.hash.slice(8), title: link.textContent }
  })

  return /^\d+$/.test(wanted)
    ? all.filter(one => one.id.startsWith(wanted)).sort((one, two) => one.id - two.id)
    : all.filter(one => has(one.text, termsOf(wanted)))
}

const search = () => {
  const terms = termsOf(box.value)
  document.body.classList.toggle('searching', terms.length > 0)
  if (!terms.length) return

  const hits = posts.filter(post => {
    const text = post.text.toLowerCase()
    return (
      terms.some(term => text.includes(term)) &&
      has(`${text} ${post.from} ${post.title}`.toLowerCase(), terms)
    )
  })

  const number = numberIn(box.value)

  if (number) {
    hits.length = 0
    terms.length = 0
  }

  const people = number ? [] : copies(members, terms)

  const topics = number
    ? threadsFor(number).map(({ node }) => {
        const copy = node.cloneNode(true)
        copy.hidden = false
        return copy
      })
    : copies(threads, terms)

  const total = people.length + topics.length + hits.length

  fill('#found-members', people, people.length)
  fill('#found-threads', topics, topics.length)
  fill(
    '#found-posts',
    hits.slice(0, LIMIT).map(post => line(post, terms)),
    hits.length,
  )
  found.querySelector('h2').textContent = total
    ? `Search results for: ${box.value.trim()}`
    : `Nothing found for: ${box.value.trim()}`
  found.querySelector('.note').textContent =
    hits.length > LIMIT
      ? `Showing the newest ${LIMIT} posts. Add a word to narrow it down.`
      : number && total
        ? `Press Enter to open thread ${number}.`
        : total
          ? ''
          : number
            ? 'There is no thread with that number.'
            : 'Try fewer words, or part of a word.'
}

box.addEventListener('keydown', event => {
  const number = numberIn(box.value)

  if (event.key === 'Enter' && number && document.getElementById(`thread-${number}`)) {
    event.preventDefault()
    clearTimeout(timer)
    location.hash = `#thread-${number}`
  }
})

const mark = terms => {
  if (!window.CSS || !CSS.highlights) return
  CSS.highlights.delete('found')
  const view = document.querySelector(':target')
  if (!view || !terms.length) return

  const ranges = []
  const pattern = patternOf(terms)

  for (const part of view.querySelectorAll('.text')) {
    const walk = document.createTreeWalker(part, NodeFilter.SHOW_TEXT)

    while (walk.nextNode())
      for (const match of walk.currentNode.data.matchAll(pattern)) {
        const range = new Range()
        range.setStart(walk.currentNode, match.index)
        range.setEnd(walk.currentNode, match.index + match[0].length)
        ranges.push(range)
      }
  }

  CSS.highlights.set('found', new Highlight(...ranges))
}

let last = []

const sync = () => {
  const isSearch = location.hash.startsWith(PREFIX)

  if (isSearch) box.value = decodeURIComponent(location.hash.slice(PREFIX.length))
  else {
    last = termsOf(box.value)
    box.value = ''
  }

  search()
  mark(isSearch ? [] : last)
}

let timer
box.addEventListener('input', () => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    const isSearch = location.hash.startsWith(PREFIX)

    if (!box.value.trim()) {
      if (isSearch) location.hash = '#top'
      return
    }

    history[isSearch ? 'replaceState' : 'pushState'](
      null,
      '',
      PREFIX + encodeURIComponent(box.value),
    )
    search()
    scrollTo(0, 0)
  }, 120)
})
addEventListener('hashchange', sync)
sync()
