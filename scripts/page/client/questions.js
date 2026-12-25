const asks = () => [...document.querySelectorAll('#asks [data-ask]')]

const answerQuestion = async (card, text) => {
  const buttons = card.querySelectorAll('button')
  const state = card.querySelector('.ask-state')
  if (card.dataset.busy) return
  card.dataset.busy = 'yes'
  for (const one of buttons) one.disabled = true
  state.classList.remove('failed')
  state.textContent = 'Sending...'

  try {
    await post({ thread: Number(card.dataset.thread), text })
    popup('Your answer is in the thread.', `#thread-${card.dataset.thread}`)
    state.textContent = 'Sent.'
    await refresh().catch(() => {})
  } catch (error) {
    state.textContent = error.message
    state.classList.add('failed')
    for (const one of buttons) one.disabled = false
  } finally {
    delete card.dataset.busy
  }
}

document.addEventListener('click', event => {
  const card = event.target.closest('.ask-do')
  const button = card && event.target.closest('button')
  if (!button) return
  if (button.dataset.answer) return void answerQuestion(card, button.dataset.answer)
  const area = card.querySelector('textarea')
  const text = area.value.trim()
  if (text) answerQuestion(card, area.dataset.start + text)
  else area.focus()
})
