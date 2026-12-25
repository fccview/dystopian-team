const drawPages = (nav, page, pages, turn, [before, after]) => {
  const wanted = `${page}/${pages}`
  nav.hidden = pages < 2
  if (nav.dataset.drawn === wanted) return
  nav.dataset.drawn = wanted

  const step = (label, to, text) => {
    const one = make('button', 'button', text || label)
    one.type = 'button'
    one.setAttribute('aria-label', label)
    one.disabled = to < 1 || to > pages
    one.onclick = () => turn(to)
    return one
  }

  const shown = [...Array(pages).keys()]
    .map(index => index + 1)
    .filter(number => number === 1 || number === pages || Math.abs(number - page) < 3)

  nav.replaceChildren(
    step(`${before} page`, page - 1, before),
    ...shown.flatMap((number, index) => {
      const one = step(`Page ${number}`, number, String(number))
      if (number === page) one.setAttribute('aria-current', 'page')
      return index && number - shown[index - 1] > 1 ? [make('span', '', '...'), one] : [one]
    }),
    step(`${after} page`, page + 1, after),
    make('span', 'small', `Page ${page} of ${pages}`),
  )
}

const openPages = new Map()

const paginate = (root = document) => {
  for (const list of root.querySelectorAll('[data-list]')) {
    const id = list.dataset.list
    const size = Number(list.dataset.size)
    const items = [...list.children]
    const pages = Math.max(1, Math.ceil(items.length / size))
    const page = Math.min(openPages.get(id) || 1, pages)

    items.forEach((item, index) => {
      item.hidden = Math.floor(index / size) + 1 !== page
    })

    for (const place of ['top', 'bottom']) {
      const nav = document.getElementById(`pages-${id}-${place}`)
      if (nav)
        drawPages(
          nav,
          page,
          pages,
          to => {
            openPages.set(id, to)
            paginate(list.parentNode.closest('.view'))
            const box = list.closest('table') || list.closest('.view')
            box.scrollIntoView()
            document
              .getElementById(nav.id)
              .querySelector('[aria-current]')
              .focus({ preventScroll: true })
          },
          ['Previous', 'Next'],
        )
    }
  }
}

const reveal = () => {
  const target = document.getElementById(location.hash.slice(1))
  if (!target) return

  const item = target.closest('[data-list]>*')
  const list = item && item.parentNode

  if (list)
    openPages.set(
      list.dataset.list,
      Math.floor([...list.children].indexOf(item) / Number(list.dataset.size)) + 1,
    )
  else if (target.classList.contains('view'))
    for (const one of target.querySelectorAll('[data-list]')) openPages.delete(one.dataset.list)
  const pane = target.closest('.pane')

  if (pane) {
    panes.set(pane.closest('.view').id, pane.dataset.pane)
    drawPanes()
    target.scrollIntoView()
  }

  if (target.nodeName === 'DETAILS') target.open = true
  const view = target.closest('.view')
  if (view) paginate(view)
  if (list) target.scrollIntoView()
}

addEventListener('hashchange', reveal)
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]')
  if (link && link.getAttribute('href') === location.hash) reveal()
})
const panes = new Map()

const drawPanes = () => {
  for (const row of document.querySelectorAll('.panes')) {
    const view = row.closest('.view')
    const buttons = [...row.children]
    const chosen = buttons.find(one => one.dataset.pane === panes.get(view.id)) || buttons[0]

    for (const one of buttons) one.setAttribute('aria-pressed', String(one === chosen))
    for (const one of view.querySelectorAll('.pane'))
      one.hidden = one.dataset.pane !== chosen.dataset.pane
  }
}

document.addEventListener('click', event => {
  const one = event.target.closest('.panes button')

  if (one) {
    panes.set(one.closest('.view').id, one.dataset.pane)
    drawPanes()
  }
})
drawPanes()
paginate()
reveal()

const CARD_WAIT = 350
const CARD_LEAVE = 200

let whoCard = null
let whoLink = null
let whoTimer

const hideWho = () => {
  clearTimeout(whoTimer)
  whoCard?.remove()
  whoCard = whoLink = null
}

const showWho = link => {
  const profile = document.getElementById(link.hash.slice(1))?.querySelector('.profile')
  hideWho()
  if (!profile || !link.isConnected || !link.getClientRects().length) return
  whoLink = link
  whoCard = make('div', 'who-card')
  whoCard.append(profile.cloneNode(true))
  document.body.append(whoCard)

  const at = link.getClientRects()[0]
  const width = whoCard.offsetWidth
  const height = whoCard.offsetHeight
  const below = at.bottom + 6

  whoCard.style.left = `${Math.max(8, Math.min(at.left, innerWidth - width - 8))}px`
  whoCard.style.top = `${Math.max(8, below + height + 8 <= innerHeight ? below : at.top - height - 6)}px`
}

document.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch') return
  if (event.target.closest('.who-card')) return clearTimeout(whoTimer)
  const link = event.target.closest('a.user')
  if (link === whoLink && link) return clearTimeout(whoTimer)
  clearTimeout(whoTimer)
  if (link) whoTimer = setTimeout(() => showWho(link), CARD_WAIT)
  else if (whoCard) whoTimer = setTimeout(hideWho, CARD_LEAVE)
})
document.documentElement.addEventListener('pointerleave', hideWho)
document.addEventListener('focusin', event => {
  const link = event.target.closest('a.user')
  if (link && link.matches(':focus-visible') && !link.closest('.who-card')) {
    clearTimeout(whoTimer)
    whoTimer = setTimeout(() => showWho(link), CARD_WAIT)
  } else if (!event.target.closest('.who-card')) hideWho()
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') hideWho()
})
document.addEventListener('click', event => {
  if (!event.target.closest('.who-card') || event.target.closest('a')) hideWho()
})
addEventListener('hashchange', hideWho)
addEventListener('scroll', hideWho, { passive: true })
