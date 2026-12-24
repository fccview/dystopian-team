const shoutRow = document.querySelector('.shout-row')
const shoutText = shoutRow.querySelector('input')
const shoutButton = shoutRow.querySelector('button')
const shoutState = shoutRow.querySelector('.state')
const shoutNames = shoutRow.querySelector('.names')
const keepShout = () => sessionStorage.setItem(SHOUT, shoutText.value)
const SHOUT = `bulletin-shout-${board}`

const shout = async () => {
  const text = shoutText.value.trim()
  if (!text || shoutButton.disabled) return shoutText.focus()
  shoutButton.disabled = true
  shoutState.classList.remove('failed')
  shoutState.textContent = 'Sending...'

  try {
    await post({ shout: { text } })
    if (shoutText.value.trim() === text) shoutText.value = ''
    shoutNames.replaceChildren()
    sessionStorage.removeItem(SHOUT)
    shoutState.textContent = ''
    await refresh().catch(() => {})
    document.querySelector('.shouts').scrollTop = 0
  } catch (error) {
    shoutState.textContent = error.message
    shoutState.classList.add('failed')
  } finally {
    shoutButton.disabled = false
    shoutText.focus()
  }
}

shoutText.value = sessionStorage.getItem(SHOUT) || ''
shoutText.addEventListener('input', () => {
  swapCode(shoutText)
  keepShout()
  if (!threadChoices(shoutText, shoutNames, keepShout)) shoutNames.replaceChildren()
})
shoutText.addEventListener('keydown', event => {
  if (event.key === 'Tab' && !event.shiftKey && shoutNames.firstChild) {
    event.preventDefault()
    shoutNames.firstChild.click()
  } else if (event.key === 'Escape') shoutNames.replaceChildren()
  else if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault()
    shout()
  }
})
shoutButton.addEventListener('click', shout)
