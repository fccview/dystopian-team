const meBox = document.querySelector('.me-box')
const meNick = meBox.querySelector('.me-nickname')
const meCrown = meBox.querySelector('.me-crown')
const meFaces = meBox.querySelector('.me-faces')
const meOthers = meBox.querySelector('.me-others')
const meSave = meBox.querySelector('.send button')
const meState = meBox.querySelector('.state')

let mePicked = null
let meOffered = []

const meTell = (text, isError) => {
  meState.textContent = text
  meState.classList.toggle('failed', !!isError)
}

const mePicture = one => (meCrown.checked ? one.crowned : one.plain)

const drawMe = () => {
  meBox.querySelector('.me-name').textContent = meNick.value.trim() || 'User'
  if (!mePicked) return
  meBox.querySelector('.me-face').src = mePicture(mePicked)
  for (const [index, button] of [...meFaces.children].entries()) {
    const one = meOffered[index]
    button.firstChild.src = mePicture(one)
    button.setAttribute('aria-pressed', String(one === mePicked))
  }
}

const offer = avatars => {
  meOffered = avatars
  meFaces.replaceChildren(
    ...avatars.map(one => {
      const button = make('button')
      const image = make('img')
      button.type = 'button'
      button.title = image.alt = one.label
      button.addEventListener('click', () => {
        mePicked = one
        meTell('')
        drawMe()
      })
      button.append(image)
      return button
    }),
  )
}

const newAvatars = async () => {
  const set = crypto.getRandomValues(new Uint32Array(1))[0]
  const response = await fetch(`/avatars/${set}.json`)
  if (!response.ok)
    throw new Error("Couldn't load the avatars. Type /bulletin page in Claude to open it again.")
  return response.json()
}

const openMe = async () => {
  if (meBox.open) return
  const facts = document.querySelector('#member-user .profile dl')
  meBox.querySelector('.me-facts').replaceChildren(...(facts ? [facts.cloneNode(true)] : []))
  meBox.querySelector('.me-full').hidden = !facts
  meTell('')
  meSave.disabled = true
  meBox.showModal()
  meNick.focus()

  try {
    const { name, hasCrown, current, avatars } = await newAvatars()
    meNick.value = name
    meCrown.checked = hasCrown
    mePicked = current
    offer(avatars)
    drawMe()
    meSave.disabled = false
  } catch (error) {
    meTell(error.message, true)
  }
}

const saveMe = async () => {
  if (meSave.disabled) return
  meSave.disabled = true
  meTell('Saving...')

  try {
    const { gender, look } = mePicked
    await post({
      profile: { name: meNick.value.trim(), avatar: { gender, look }, hasCrown: meCrown.checked },
    })
    await refresh().catch(() => {})
    meBox.close()
    popup('Saved your profile.')
  } catch (error) {
    meTell(error.message, true)
  } finally {
    meSave.disabled = false
  }
}

meNick.addEventListener('input', () => {
  meTell('')
  drawMe()
})
meNick.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing) return
  event.preventDefault()
  saveMe()
})
meCrown.addEventListener('change', () => {
  meTell('')
  drawMe()
})
meOthers.addEventListener('click', async () => {
  meOthers.disabled = true

  try {
    offer((await newAvatars()).avatars)
    drawMe()
  } catch (error) {
    meTell(error.message, true)
  } finally {
    meOthers.disabled = false
  }
})
meSave.addEventListener('click', saveMe)
meBox.addEventListener('click', event => {
  if (event.target === meBox || event.target.closest('.me-close, .me-full')) meBox.close()
})
document.addEventListener('click', event => {
  if (event.target.closest('.me, .me-change')) openMe()
})
