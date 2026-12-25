const HASH = /(^|[\s(])((?:threads? )?#(?!\s)([^\n#@]{0,40}))$/i

const threadAt = field => {
  const before = field.value.slice(0, field.selectionStart)
  return inCode(before) ? null : HASH.exec(before)
}

const threadChoices = (field, names, after) => {
  const found = threadAt(field)
  if (!found) return false
  names.replaceChildren(
    ...threadsFor(found[3])
      .slice(0, 8)
      .map(({ id, title }) => {
        const one = make(
          'button',
          '',
          `#${id} ${title.length > 60 ? `${title.slice(0, 60)}...` : title}`,
        )

        one.type = 'button'

        one.onclick = () => {
          const at = field.selectionStart
          field.setRangeText(`thread #${id} `, at - found[2].length, at, 'end')
          names.replaceChildren()
          after()
          field.focus()
        }

        return one
      }),
  )
  return true
}

const compose = (root, draftOf, submit) => {
  const area = root.querySelector('textarea')
  const names = root.querySelector('.names')
  const state = root.querySelector('.state')
  const button = root.querySelector('.send button')

  let isBusy = false

  const tell = (text, isError) => {
    state.textContent = text
    state.classList.toggle('failed', !!isError)
  }

  const keep = () => sessionStorage.setItem(draftOf(), area.value)
  const memes = memePicker(root, area)

  const codeAt = () => {
    const before = area.value.slice(0, area.selectionStart)
    return inCode(before) ? null : /(^|[^\w:.\/]):([a-z0-9_+-]{2,40})$/.exec(before)
  }

  const suggestEmoji = code =>
    names.replaceChildren(
      ...Object.keys(emojis)
        .filter(name => name.startsWith(code))
        .sort((one, two) => one.length - two.length)
        .slice(0, 8)
        .map(name => {
          const one = make('button', '', `${emojis[name]} :${name}:`)
          one.type = 'button'

          one.onclick = () => {
            const at = area.selectionStart
            area.setRangeText(emojis[name], at - code.length - 1, at, 'end')
            names.replaceChildren()
            keep()
            area.focus()
          }

          return one
        }),
    )

  const wordAt = () => /(^|\s)@([^@\n]{0,40})$/u.exec(area.value.slice(0, area.selectionStart))

  const pick = name => {
    const word = wordAt()
    const from = word ? area.selectionStart - word[2].length - 1 : area.selectionStart

    area.setRangeText(`@${name} `, from, area.selectionStart, 'end')
    names.replaceChildren()
    keep()
    area.focus()
  }

  const suggest = () => {
    const code = codeAt()
    if (code) return suggestEmoji(code[2])
    if (threadChoices(area, names, keep)) return

    const word = wordAt()

    const everyone = [...document.querySelectorAll('#members .here .user')]
      .map(one => one.textContent)
      .filter(name => name.toLowerCase() !== 'user')

    const starts = name => name.toLowerCase().startsWith(word[2].toLowerCase())
    names.replaceChildren(
      ...(word
        ? [...everyone.filter(starts).slice(0, 8), ...['everyone'].filter(starts)].map(name => {
            const one = make('button', '', `@${name}`)
            one.type = 'button'
            one.onclick = () => pick(name)
            return one
          })
        : []),
    )
  }

  const send = async () => {
    if (isBusy) return
    isBusy = true
    tell('Posting...')

    try {
      await submit(area, tell, memes)
    } catch (error) {
      tell(`${error.message} Your text is kept.`, true)
    } finally {
      isBusy = false
    }
  }

  area.addEventListener('input', () => {
    swapCode(area)
    keep()
    suggest()
    if (!isBusy) tell('')
  })
  area.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      send()
    } else if (event.key === 'Tab' && !event.shiftKey && names.firstChild) {
      event.preventDefault()
      names.firstChild.click()
    } else if (event.key === 'Escape') names.replaceChildren()
  })
  button.addEventListener('click', send)
  const opener = root.querySelector('.emoji-open')
  opener.addEventListener('click', () =>
    openEmojis(opener, emoji => {
      area.setRangeText(emoji, area.selectionStart, area.selectionEnd, 'end')
      keep()
      area.focus()
    }),
  )
  return {
    area,
    keep,
    load: () => {
      memes.clear()
      area.value = sessionStorage.getItem(draftOf()) || ''
      names.replaceChildren()
      if (!isBusy) tell('')
    },
  }
}
