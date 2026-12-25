let thread = 0
const draftOf = () => `bulletin-draft-${board}-${thread}`

const reply = compose(live, draftOf, async (area, tell, memes) => {
  const text = area.value.trim()
  const to = thread
  const draft = draftOf()

  const given = memes.given
  if (!text && !given.meme) return tell('Write something first.', true)
  const place = await post({ thread: to, text, ...given })
  sessionStorage.removeItem(draft)

  if (thread === to) {
    memes.clear()
    area.value = ''
    tell('Posted.')
  }

  refresh()
    .catch(() => {})
    .then(() => {
      if (thread === to && viewed()) location.hash = `#thread-${to}-post-${place}`
    })
})

const places = fresh.querySelector('.place')
const newPlace = fresh.querySelector('.new-place')
const newName = newPlace.querySelector('input')
const newHome = newPlace.querySelector('select')

const choosePlace = () => {
  newPlace.hidden = places.value !== ''
  if (newPlace.hidden) return

  const optionOf = (value, label) => {
    const one = make('option', '', label)
    one.value = value
    return one
  }

  newHome.replaceChildren(
    optionOf('', 'Nothing, it is a main category'),
    ...[...places.options]
      .filter(one => one.dataset.top)
      .map(one => optionOf(one.value, one.value)),
  )
  newName.focus()
}

places.addEventListener('change', choosePlace)

const title = fresh.querySelector('.title-box')
const TITLE = `bulletin-title-${board}`

const starter = compose(
  fresh,
  () => `bulletin-draft-${board}-new`,
  async (area, tell, memes) => {
    const isNew = places.value === ''

    const start = {
      section: places.value,
      ...memes.given,
      ...(isNew && { category: { name: newName.value.trim(), parent: newHome.value } }),
      title: title.value.trim(),
      text: area.value.trim(),
    }

    if (isNew && !newName.value.trim()) return tell('Give the new category a name.', true)
    if (!start.title || (!start.text && !start.meme))
      return tell('A thread needs a title and a message.', true)
    const id = await post({ start })
    tell('')
    title.value = area.value = newName.value = ''
    memes.clear()

    if (isNew) {
      places.selectedIndex = 0
      choosePlace()
    }

    title.dispatchEvent(new Event('input'))
    area.dispatchEvent(new Event('input'))
    refresh()
      .catch(() => {})
      .then(() => {
        location.hash = `#thread-${id}`
      })
  },
)

title.value = sessionStorage.getItem(TITLE) || ''
title.addEventListener('input', () => swapCode(title))
title.addEventListener('input', () => sessionStorage.setItem(TITLE, title.value))
starter.load()

const place = () => {
  const view = viewed()
  live.hidden = !view || !view.id.startsWith('thread-')
  if (live.hidden) return
  const id = Number(view.id.slice(7))

  if (id !== thread) {
    thread = id
    reply.load()
  }
}

const reacting = new Set()

const react = async ({ thread, post: number, emoji }) => {
  const id = [thread, number, emoji].join(' ')
  if (reacting.has(id)) return
  reacting.add(id)

  try {
    await post({ reaction: { thread: Number(thread), post: Number(number), emoji } })
    await refresh().catch(() => {})
  } catch (error) {
    popup(error.message, null, true)
  } finally {
    reacting.delete(id)
  }
}

const permit = async button => {
  const { name, allow } = button.dataset
  button.disabled = true

  try {
    await post({ permit: { name, isAllowed: !!allow } })
    await refresh().catch(() => {})
    popup(name + (allow ? ' can now tag @everyone.' : ' can no longer tag @everyone.'))
  } catch (error) {
    popup(error.message, null, true)
  } finally {
    button.disabled = false
  }
}

document.addEventListener('click', event => {
  const allowing = event.target.closest('.permit')
  if (allowing) return void permit(allowing)
  const given = event.target.closest('button.emoji')
  if (given) return void react({ ...given.dataset })
  const opener = event.target.closest('.react-open')
  if (opener) {
    const target = { ...opener.dataset }
    return openEmojis(opener, emoji => react({ ...target, emoji }))
  }
  const to = event.target.closest('.to')
  if (!to) return

  const { area, keep } = reply
  const tag = `@${to.dataset.name} `

  if (!area.value.includes(tag)) {
    area.setRangeText(
      (area.value && !/\s$/.test(area.value) ? '\n' : '') + tag,
      area.value.length,
      area.value.length,
      'end',
    )
    keep()
  }

  live.scrollIntoView({ block: 'center' })
  area.focus({ preventScroll: true })
})
