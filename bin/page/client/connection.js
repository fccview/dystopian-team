const board = location.pathname.slice(1)
const KEY = `bulletin-key-${board}`
const SEEN = `bulletin-seen-${board}`
const PER_PAGE = 20

if (location.hash.startsWith('#key=')) {
  localStorage.setItem(KEY, location.hash.slice(5))
  history.replaceState(null, '', '#top')
}

const secret = localStorage.getItem(KEY)
const live = document.querySelector('#answer')
const fresh = document.querySelector('#new')
const light = document.querySelector('.light')
const popups = document.querySelector('.popups')
const tab = document.querySelector('.alerts-tab')
const pager = document.querySelector('#alerts .pager')
const readAll = document.querySelector('.read-all')

document.body.classList.toggle('writable', !!secret)

const viewed = () => {
  const target = document.getElementById(location.hash.slice(1))
  return target && !document.body.classList.contains('searching') ? target.closest('.view') : null
}

const popup = (text, href, isError) => {
  const one = make(href ? 'a' : 'div', isError ? 'popup failed' : 'popup', text)
  if (href) one.href = href
  one.onclick = () => one.remove()
  popups.append(one)
  setTimeout(() => one.remove(), 9000)
  while (popups.childElementCount > 4) popups.firstChild.remove()
}

const sign = async payload =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(`${secret}\n${payload}\n${secret}`),
      ),
    ),
  ]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')

const post = async body => {
  const id = crypto.randomUUID()
  const payload = JSON.stringify({ id, board, at: Date.now(), ...body })

  let response

  try {
    response = await fetch(`/${board}/reply`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, payload, signature: await sign(payload) }),
    })
  } catch {
    throw new Error('The forum is not running. Open this page again from the board.')
  }

  const answer = await response.text()
  if (!response.ok) throw new Error(answer)
  return answer
}
