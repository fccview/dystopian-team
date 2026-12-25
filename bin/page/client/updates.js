const isOwn = node => node.id === 'found' || (node.nodeType === 1 && node.classList.contains('own'))

const morph = (old, now) => {
  if (old.isEqualNode(now)) return

  if (old.nodeType !== 1) {
    old.data = now.data
    return
  }

  for (const { name } of [...old.attributes])
    if (!now.hasAttribute(name) && name !== 'open') old.removeAttribute(name)
  for (const { name, value } of now.attributes)
    if (old.getAttribute(name) !== value) old.setAttribute(name, value)

  const picked = old.nodeName === 'SELECT' ? old.value : null
  const known = new Map([...old.children].filter(one => one.id).map(one => [one.id, one]))

  let spot = old.firstChild

  for (const child of [...now.childNodes]) {
    const match = child.id
      ? known.get(child.id)
      : spot && !spot.id && spot.nodeName === child.nodeName
        ? spot
        : null

    if (!match) {
      old.insertBefore(document.importNode(child, true), spot)
      continue
    }

    if (match === spot) spot = spot.nextSibling
    else old.insertBefore(match, spot)
    if (!isOwn(child)) morph(match, child)
  }

  while (spot) {
    const next = spot.nextSibling
    spot.remove()
    spot = next
  }

  if (picked !== null && old.value !== picked && [...old.options].some(one => one.value === picked))
    old.value = picked
}

let running = null
let again = false

const update = async () => {
  const response = await fetch(location.pathname, { cache: 'no-store' })
  if (!response.ok) throw new Error("Couldn't load the page.")

  const now = new DOMParser().parseFromString(await response.text(), 'text/html')
  const before = new Set(alerts().map(row => row.dataset.alert))
  const asked = new Set(asks().map(row => row.id))

  for (const part of ['main', '.brand', '.foot', '#faces', '.me'])
    morph(document.querySelector(part), now.querySelector(part))
  drawStaff()
  drawMinds()
  drawPanes()
  drawWeb()
  paginate()
  collect()
  if (document.body.classList.contains('searching')) search()
  const added = alerts().filter(row => !before.has(row.dataset.alert) && isNew(row))
  if (added.length) pop(added)
  for (const one of asks()) if (!asked.has(one.id)) popup(one.dataset.ask, `#${one.id}`)
  visit()
}

const refresh = () => {
  if (running) {
    again = true
    return running
  }

  running = (async () => {
    do {
      again = false
      await update()
    } while (again)
  })().finally(() => {
    running = null
  })
  return running
}

let wait = 1000

const connect = () => {
  const socket = new WebSocket(`ws://${location.host}/${board}/live`)

  socket.onopen = () => {
    wait = 1000
    light.textContent = 'Live'
    light.classList.add('on')
    refresh().catch(() => {})
  }

  socket.onmessage = () => refresh().catch(() => {})

  socket.onclose = () => {
    light.textContent = 'Not connected'
    light.classList.remove('on')
    setTimeout(connect, wait)
    wait = Math.min(wait * 2, 15000)
  }
}

const moved = () => {
  place()
  visit()
}

addEventListener('hashchange', moved)
document.addEventListener('visibilitychange', visit)
addEventListener('storage', event => {
  if (event.key === SEEN && event.newValue) {
    seen = JSON.parse(event.newValue)
    drawAlerts()
  }
})
box.addEventListener('input', () => setTimeout(moved, 200))
moved()
connect()
