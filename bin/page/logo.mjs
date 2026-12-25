const BUBBLE =
  'M14 5h36a10 10 0 0 1 10 10v24a10 10 0 0 1-10 10H31L18 60V49h-4A10 10 0 0 1 4 39V15A10 10 0 0 1 14 5z'
const EYE = 'M11 23.5 53 20.5Q50 41 32 41 15 41 11 23.5z'
const LID = 'M9.5 20.5 54.5 17.3'

const THEMED = {
  top: 'var(--logo-top)',
  bottom: 'var(--logo-bottom)',
  iris: 'var(--logo-accent-top)',
  rim: 'var(--logo-accent-bottom)',
  line: 'var(--folder-line)',
}
const CLASSIC = {
  top: '#8ba3d6',
  bottom: '#3d548a',
  iris: '#ffc069',
  rim: '#d9700a',
  line: '#42598c',
}

const stops = (from, to) =>
  `<stop offset="0" style="stop-color:${from}"/><stop offset="1" style="stop-color:${to}"/>`

const draw = ({ top, bottom, iris, rim, line }, attributes, before = '') =>
  [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" ${attributes}>${before}`,
    `<defs><linearGradient id="logo-bubble" x2="0" y2="1">${stops(top, bottom)}</linearGradient>`,
    `<linearGradient id="logo-iris" x2="0" y2="1">${stops(iris, rim)}</linearGradient>`,
    `<clipPath id="logo-eye"><path d="${EYE}"/></clipPath></defs>`,
    `<path d="${BUBBLE}" fill="url(#logo-bubble)" style="stroke:${line}" stroke-width="1.5"/>`,
    `<g class="logo-eye" clip-path="url(#logo-eye)"><path d="${EYE}" fill="#fff"/>`,
    '<g class="logo-iris"><circle cx="34" cy="28" r="10.5" fill="url(#logo-iris)"/>',
    '<circle cx="34" cy="28" r="5" fill="#1a1410"/><circle cx="37.5" cy="25.5" r="1.8" fill="#fff"/></g></g>',
    `<path d="${LID}" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/></svg>`,
  ].join('')

export const logo = () => draw(THEMED, 'class="logo" aria-hidden="true"')

export const favicon = () =>
  `data:image/svg+xml;base64,${Buffer.from(draw(CLASSIC, '')).toString('base64')}`

export function logoFile() {
  const names = Object.keys(CLASSIC)
  const colors = Object.fromEntries(names.map(name => [name, `var(--${name})`]))
  const light = names.map(name => `--${name}:${CLASSIC[name]}`).join(';')
  const dark = '--top:#a9bdf0;--bottom:#4f69a8;--iris:#ffcf87;--rim:#ee8213;--line:#7f97d1'
  const styles = `<style>:root{${light}}@media(prefers-color-scheme:dark){:root{${dark}}}</style>`
  return `${draw(colors, 'role="img" aria-label="Dystopian Team"', styles)}\n`
}
