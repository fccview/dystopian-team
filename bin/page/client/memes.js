let emojis = {}
let memeList = null

fetch('/emojis.json')
  .then(response => response.json())
  .then(all => {
    emojis = all
  })
  .catch(() => {})
const inCode = text => text.split('\x60').length % 2 === 0

const swapCode = field => {
  const end = field.selectionStart
  const before = field.value.slice(0, end)
  const code = /(^|[^\w:.\/]):([a-z0-9_+-]+):$/.exec(before)

  if (!code || !Object.hasOwn(emojis, code[2]) || inCode(before)) return
  field.setRangeText(emojis[code[2]], end - code[2].length - 2, end, 'end')
}

const loadMemes = () =>
  (memeList ??= fetch('/memes.json')
    .then(async response => {
      const text = await response.text()
      if (!response.ok) throw new Error(text)
      return JSON.parse(text)
    })
    .catch(error => {
      memeList = null
      throw error
    }))

const memePicker = (root, area) => {
  const panel = root.querySelector('.memes')
  const shown = root.querySelector('.attached')

  let meme = null

  const press = (label, act) => {
    const one = make('button', 'button', label)
    one.type = 'button'
    one.onclick = act
    return one
  }

  const drawMeme = () =>
    shown.replaceChildren(
      ...(meme
        ? [
            `Meme: ${meme.name}, ${meme.captions.filter(Boolean).join(' / ')}`,
            press('Remove', () => {
              meme = null
              drawMeme()
            }),
          ]
        : []),
    )

  const imageOf = one => {
    const image = make('img')
    image.loading = 'lazy'
    image.alt = one.name
    image.src = `/memes/${one.id}.jpg`
    return image
  }

  const choose = one => {
    const fields = Array.from({ length: one.lines }, (_, index) => {
      const field = make('input')
      field.type = 'text'
      field.maxLength = 150
      field.placeholder = one.example[index] || `Caption ${index + 1}`
      field.setAttribute('aria-label', `Caption ${index + 1}`)
      field.addEventListener('input', () => swapCode(field))
      field.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault()
          ;(fields[index + 1] || add).focus()
        }
      })
      return field
    })

    const add = press('Add to message', () => {
      const captions = fields.map(field => field.value.trim())
      if (!captions.some(Boolean)) return fields[0].focus()
      meme = { id: one.id, name: one.name, captions }
      drawMeme()
      panel.hidden = true
      area.focus()
    })

    const box = make('div', 'meme-make')
    const row = make('div', 'meme-row')

    row.append(add, press('Other memes', browse))
    box.append(make('b', '', one.name), imageOf(one), ...fields, row)
    panel.replaceChildren(box)
    fields[0].focus()
  }

  const browse = async () => {
    panel.hidden = false
    panel.replaceChildren('Loading the memes...')
    let list

    try {
      list = await loadMemes()
    } catch (error) {
      return panel.replaceChildren(error.message)
    }

    const find = make('input')
    const grid = make('div', 'meme-grid')

    find.type = 'search'
    find.placeholder = 'Search memes'
    find.setAttribute('aria-label', 'Search memes')

    const fill = () => {
      const terms = termsOf(find.value)

      const hits = list.filter(one =>
        has([one.name, ...one.keywords, ...one.example].join(' ').toLowerCase(), terms),
      )

      grid.replaceChildren(
        ...(hits.length
          ? hits.map(one => {
              const button = make('button')
              button.type = 'button'
              button.append(imageOf(one), one.name)
              button.onclick = () => choose(one)
              return button
            })
          : ['No memes match. Try fewer words.']),
      )
    }

    find.addEventListener('input', fill)
    fill()
    panel.replaceChildren(find, grid)
    find.focus()
  }

  root.querySelector('.meme-open').addEventListener('click', () => {
    if (panel.hidden) browse()
    else panel.hidden = true
  })
  return {
    get given() {
      return meme ? { meme: { id: meme.id, captions: meme.captions } } : {}
    },
    clear: () => {
      meme = null
      drawMeme()
      panel.hidden = true
    },
  }
}
