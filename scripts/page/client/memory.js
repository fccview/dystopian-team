const mindView = document.querySelector('#mind')
const mindText = mindView.querySelector('textarea')
const mindAbout = mindView.querySelector('.mind-about')
const [mindSave, mindDrop] = mindView.querySelectorAll('.send button')
const mindState = mindView.querySelector('.state')

let mind = null
let isSure = false

const SURE = 'Delete for good'
const SURE_MS = 5000

const tellMind = (text, isError) => {
  mindState.textContent = text
  mindState.classList.toggle('failed', !!isError)
}

const unsure = () => {
  isSure = false
  mindDrop.textContent = 'Delete'
}

const openMind = given => {
  mind = given
  const isSkill = !!mind.skill
  mindView.querySelector('h3').textContent =
    mind.name + (isSkill ? `, skill ${mind.skill}` : `, ${mind.label.toLowerCase()}`)
  mindView.querySelector('.mind-label').textContent = isSkill ? 'The skill' : 'The line'
  mindAbout.hidden = !isSkill
  mindAbout.querySelector('input').value = mind.about || ''
  mindText.maxLength = isSkill ? 8000 : 160
  mindText.classList.toggle('long', isSkill)
  mindText.value = mind.text
  unsure()
  tellMind('')
}

const sendMind = async act => {
  const { name, session, line, skill } = mind
  mindSave.disabled = mindDrop.disabled = true
  tellMind('Saving...')

  try {
    const said = await post({
      mind: {
        act,
        name,
        session,
        line,
        skill,
        ...(act === 'edit' || act === 'skill' ? { text: mindText.value } : {}),
        ...(act === 'skill' ? { about: mindAbout.querySelector('input').value } : {}),
      },
    })

    tellMind('')
    await refresh().catch(() => {})
    popup(said)
    if (location.hash === '#mind') history.back()
  } catch (error) {
    tellMind(error.message, true)
  } finally {
    mindSave.disabled = mindDrop.disabled = false
    unsure()
  }
}

mindSave.addEventListener('click', () => {
  if (mind) sendMind(mind.skill ? 'skill' : 'edit')
})
mindDrop.addEventListener('click', () => {
  if (!mind) return

  if (!isSure) {
    isSure = true
    mindDrop.textContent = SURE
    return
  }

  sendMind(mind.skill ? 'skill-drop' : 'drop')
})

const dropMind = async button => {
  if (button.textContent !== SURE) {
    button.textContent = SURE
    setTimeout(() => {
      if (!button.disabled) button.textContent = 'Delete'
    }, SURE_MS)
    return
  }

  const { name, session, line, skill } = JSON.parse(button.dataset.mind)
  button.disabled = true

  try {
    const said = await post({
      mind: { act: skill ? 'skill-drop' : 'drop', name, session, line, skill },
    })

    popup(said)
    await refresh().catch(() => {})
  } catch (error) {
    popup(error.message, '', true)
  } finally {
    button.disabled = false
    button.textContent = 'Delete'
  }
}

document.addEventListener('click', event => {
  const drop = event.target.closest('.mind-drop')
  if (drop && event.detail < 2) dropMind(drop)
  const link = event.target.closest('.mind-edit')
  if (link) openMind(JSON.parse(link.dataset.mind))
  const part = event.target.closest('[data-part]')

  if (part) {
    for (const one of document.querySelectorAll('[data-part]'))
      one.setAttribute('aria-pressed', String(one === part))
    drawMinds()
  }
})
document.addEventListener('change', event => {
  if (event.target.closest('.mind-session')) drawMinds()
})

const drawMinds = () => {
  const part = document.querySelector('[data-part][aria-pressed=true]').dataset.part
  for (const one of document.querySelectorAll('.mind-kind'))
    one.hidden = part ? one.dataset.kind !== part : 'empty' in one.dataset
  for (const pick of document.querySelectorAll('.mind-session'))
    for (const one of pick.closest('.minds').querySelectorAll('.session'))
      one.hidden = one.dataset.session !== pick.value
  if (!mind && location.hash === '#mind') location.hash = '#memory'
}

drawMinds()
