const LINK = /https?:\/\/[^\s<>"'`)\]]+/g
const SHARED = /^(?:co|com|org|net|ac|gov|edu)$/
export const SHAPES = [
  [/^\/browse\/[A-Z][A-Z\d_]+-\d+/, 'jira'],
  [/^\/wiki\/spaces\//, 'confluence'],
  [/^\/[^/]+\/.+\/-\//, 'gitlab'],
]

export const linksIn = texts => texts.flatMap(text => text.match(LINK) ?? [])

export const parsed = url => {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

export function refOf(url, { hosts = {}, pictures = {} } = {}) {
  const address = parsed(url)
  if (!address) return null
  const shape = SHAPES.find(([pattern]) => pattern.test(address.pathname))?.[1]
  return [shape, hosts[address.host]].find(ref => ref && Object.hasOwn(pictures, ref)) ?? null
}

export function refForHost(hostname, refs) {
  if (/^[\d.]+$/.test(hostname)) return null
  const labels = hostname.toLowerCase().split('.')
  if (labels.length === 1) return Object.hasOwn(refs, labels[0]) ? labels[0] : null
  const names = labels.slice(0, SHARED.test(labels.at(-2)) && labels.length > 2 ? -2 : -1)
  const main = names.at(-1)
  const others = names.slice(0, -1).reverse()
  const found = [...others.map(one => `${main}-${one}`), main, ...others]
  return found.find(one => Object.hasOwn(refs, one)) ?? null
}

export function refInTitle(title, refs) {
  const words = title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  for (let size = Math.min(4, words.length); size > 0; size--)
    for (let at = 0; at + size <= words.length; at++) {
      const name = words.slice(at, at + size).join('-')
      if (name.length > 3 && Object.hasOwn(refs, name)) return name
    }
  return null
}

export function isPlain(svg) {
  if (/<image|rgba?\(|hsla?\(/i.test(svg)) return false
  const colors = [...svg.matchAll(/#([\da-f]{6}|[\da-f]{3})\b/gi)].map(([, hex]) =>
    (hex.length === 3 ? [...hex].map(one => one + one).join('') : hex).toLowerCase(),
  )
  const isGrey = hex => {
    const parts = [0, 2, 4].map(at => Number.parseInt(hex.slice(at, at + 2), 16))
    return Math.max(...parts) - Math.min(...parts) < 24
  }
  return new Set(colors).size <= 1 && colors.every(isGrey)
}
