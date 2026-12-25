const alerts = () => [...document.querySelectorAll('#alerts tr[data-alert]')]

let seen = JSON.parse(localStorage.getItem(SEEN) || 'null')
let page = 1
let kind = ''

const saveSeen = () => localStorage.setItem(SEEN, JSON.stringify(seen))

if (!seen) {
  seen = { until: alerts()[0]?.dataset.at || '', ids: [] }
  saveSeen()
}

const isNew = row => row.dataset.at > seen.until && !seen.ids.includes(row.dataset.alert)
const name = document.title

const turn = to => {
  page = to
  drawAlerts()
  document.querySelector('#alerts').scrollIntoView()
  pager.querySelector('[aria-current]')?.focus({ preventScroll: true })
}

const kinds = [...document.querySelectorAll('#alerts .kinds button')]

const drawAlerts = () => {
  const every = alerts()
  const count = every.filter(isNew).length
  const unread = one => every.filter(row => row.dataset.kind === one && isNew(row)).length

  if (!kind) kind = (kinds.find(one => unread(one.dataset.kind)) || kinds[0]).dataset.kind

  for (const one of kinds) {
    const fresh = unread(one.dataset.kind)
    one.textContent = one.dataset.label + (fresh ? ` (${fresh})` : '')
    one.classList.toggle('has-new', fresh > 0)
    one.setAttribute('aria-pressed', one.dataset.kind === kind)
  }

  const rows = every.filter(row => row.dataset.kind === kind)
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE))

  page = Math.min(page, pages)
  for (const row of every) row.hidden = true
  document.querySelector('#alerts .none').hidden = rows.length > 0
  rows.forEach((row, index) => {
    row.hidden = Math.floor(index / PER_PAGE) + 1 !== page
    row.classList.toggle('fresh', isNew(row))
  })
  drawPages(pager, page, pages, turn, ['Newer', 'Older'])
  readAll.disabled = !count
  const waiting = asks().length
  const mark = tab.querySelector('.waiting')
  const news = tab.querySelector('.news')
  news.textContent = count || ''
  news.hidden = !count
  mark.hidden = !waiting
  mark.querySelector('b').textContent = waiting
  tab.title = [
    count === 1 ? '1 new notification' : `${count || 'No'} new notifications`,
    waiting && (waiting === 1 ? '1 question for you' : `${waiting} questions for you`),
  ]
    .filter(Boolean)
    .join(', ')
  tab.setAttribute('aria-label', tab.title)
  tab.classList.toggle('has-new', count + waiting > 0)
  document.title = (count + waiting ? `(${count + waiting}) ` : '') + name
}

for (const one of kinds)
  one.addEventListener('click', () => {
    kind = one.dataset.kind
    page = 1
    drawAlerts()
  })
readAll.addEventListener('click', () => {
  seen = { until: alerts()[0]?.dataset.at || '', ids: [] }
  saveSeen()
  drawAlerts()
})

const visit = () => {
  const view = viewed()

  if (view && document.visibilityState === 'visible') {
    const read = alerts()
      .filter(row => row.dataset.thread === view.id && isNew(row))
      .map(row => row.dataset.alert)

    if (read.length) {
      const kept = new Set(alerts().map(row => row.dataset.alert))
      seen.ids = [...seen.ids.filter(id => kept.has(id)), ...read]
      saveSeen()
    }
  }

  drawAlerts()
}

const pop = rows => {
  if (rows.length > 3) return popup(`${rows.length} new notifications`, '#alerts')

  for (const row of rows) {
    const link = row.querySelector('.title')
    popup(link.textContent, link.getAttribute('href'))
  }
}
