const QUICK = ['👍', '👎', '👀', '✅', '😂', '🔥', '🚀', '🎉']
const GROUPS = [
  ['Smileys', 'grinning'],
  ['People', 'wave'],
  ['Animals and nature', 'monkey_face'],
  ['Food and drink', 'grapes'],
  ['Travel and places', 'earth_africa'],
  ['Activities', 'jack_o_lantern'],
  ['Objects', 'eyeglasses'],
  ['Symbols', 'atm'],
  ['Flags', 'checkered_flag'],
]

let emojiPanel = null
let emojiOpener = null

const emojiList = () => {
  const names = new Map()
  for (const [name, emoji] of Object.entries(emojis))
    names.set(emoji, [...(names.get(emoji) ?? []), name])
  return [...names].map(([emoji, all]) => ({ emoji, names: all }))
}

const emojiGroups = list => {
  const starts = GROUPS.map(([label, first]) => ({
    label,
    at: list.findIndex(one => one.names.includes(first)),
  }))
  const inside = starts.map(({ label, at }, index) => ({
    label,
    list: list.slice(at, starts[index + 1]?.at),
  }))
  const before = list.slice(0, starts[0].at)
  return inside.map(one =>
    one.label === 'Symbols' ? { ...one, list: [...one.list, ...before] } : one,
  )
}

const closeEmojis = () => {
  emojiPanel?.remove()
  emojiOpener?.setAttribute('aria-expanded', 'false')
  emojiPanel = emojiOpener = null
}

const placePanel = opener => {
  const at = opener.getBoundingClientRect()
  const { offsetWidth: width, offsetHeight: height } = emojiPanel
  const isBelow = at.bottom + height + 14 <= innerHeight || at.top < height + 14
  const isRight = at.left > innerWidth / 2
  const left = Math.max(8, isRight ? at.right - width : at.left)
  emojiPanel.style.left = `${left + scrollX}px`
  emojiPanel.style.top = `${(isBelow ? at.bottom + 6 : at.top - height - 6) + scrollY}px`
}

const openEmojis = (opener, choose) => {
  const isSame = emojiOpener === opener
  closeEmojis()
  if (isSame) return

  const list = emojiList()
  const find = make('input')
  const shown = make('div', 'emoji-list')

  const buttonFor = ({ emoji, names }) => {
    const one = make('button', '', emoji)
    one.type = 'button'
    one.title = `:${names[0]}:`
    one.setAttribute('aria-label', names[0].replaceAll('_', ' '))
    one.onclick = () => {
      closeEmojis()
      choose(emoji)
    }
    return one
  }

  const groupOf = ({ label, list: inside }) => {
    const group = make('div', 'emoji-group')
    const grid = make('div', 'emoji-grid')
    grid.append(...inside.map(buttonFor))
    group.append(make('b', '', label), grid)
    return group
  }

  const quick = QUICK.map(emoji => list.find(one => one.emoji === emoji)).filter(Boolean)
  const groups = list.length
    ? [{ label: 'Often used', list: quick }, ...emojiGroups(list)].map(groupOf)
    : ["Couldn't load the emojis. Reload the page."]

  const fill = () => {
    const terms = termsOf(find.value.replaceAll(':', ' ').replaceAll('_', ' '))
    if (!terms.length) return shown.replaceChildren(...groups)
    const hits = list.filter(one => has(one.names.join(' ').replaceAll('_', ' '), terms))
    shown.replaceChildren(
      hits.length ? groupOf({ label: 'Found', list: hits }) : 'No emojis match. Try another word.',
    )
  }

  find.type = 'search'
  find.placeholder = 'Search emojis'
  find.setAttribute('aria-label', 'Search emojis')
  find.addEventListener('input', fill)
  find.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (find.value.trim()) shown.querySelector('button')?.click()
  })

  emojiPanel = make('div', 'emoji-panel')
  emojiPanel.setAttribute('role', 'dialog')
  emojiPanel.setAttribute('aria-label', 'Choose an emoji')
  emojiPanel.append(find, shown)
  emojiOpener = opener
  opener.setAttribute('aria-expanded', 'true')
  fill()
  document.body.append(emojiPanel)
  placePanel(opener)
  find.focus({ preventScroll: true })
}

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !emojiPanel) return
  const opener = emojiOpener
  closeEmojis()
  opener.focus({ preventScroll: true })
})
document.addEventListener('pointerdown', event => {
  if (emojiPanel && !emojiPanel.contains(event.target) && !emojiOpener.contains(event.target))
    closeEmojis()
})
addEventListener('hashchange', closeEmojis)
addEventListener('resize', closeEmojis)
