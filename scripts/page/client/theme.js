const THEME = 'bulletin-theme'
const themes = document.querySelector('#theme')

const wear = theme => {
  if (theme) document.documentElement.dataset.theme = theme
  else delete document.documentElement.dataset.theme
  themes.value = theme
}

const savedTheme = () => {
  try {
    return localStorage.getItem(THEME) ?? ''
  } catch {
    return ''
  }
}

const isTheme = theme => [...themes.options].some(one => one.value === theme)

wear(isTheme(savedTheme()) ? savedTheme() : '')

themes.addEventListener('change', () => {
  wear(themes.value)

  try {
    localStorage.setItem(THEME, themes.value)
  } catch {}
})

addEventListener('storage', event => {
  if (event.key === THEME) wear(isTheme(event.newValue) ? event.newValue : '')
})
