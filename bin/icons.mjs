import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { kept, save } from './kept.mjs'
import { SHAPES, isPlain, linksIn, parsed, refForHost, refInTitle } from './sites.mjs'

const SOURCE = 'https://cdn.jsdelivr.net/gh/selfhst/icons@main'
const HOUR_MS = 60 * 60_000
const LIST_AGE_MS = 7 * 24 * HOUR_MS
const FOUND_AGE_MS = 24 * HOUR_MS
const WAIT_MS = 3_000
const MOST_BYTES = 150_000
const MOST_HOPS = 3
const REF = /^[\w.-]+$/
const PRIVATE =
  /^(?:localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|[^.]+|.+\.(?:local|localhost|lan|home|internal|home\.arpa))$/
async function pageAt(origin, signal) {
  let url = `${origin}/`
  for (let hops = 0; hops <= MOST_HOPS; hops++) {
    const response = await fetch(url, { signal, redirect: 'manual' })
    const next = response.headers.get('location')
    if (!next) return (await response.text()).slice(0, MOST_BYTES)
    await response.body?.cancel()
    url = new URL(next, url).href
    if (new URL(url).origin !== origin) return ''
  }
  return ''
}

function titlesOf(page) {
  const named = [...page.matchAll(/<meta\b[^>]*>/gi)]
    .map(([tag]) => tag)
    .filter(tag =>
      /=["'](?:application-name|apple-mobile-web-app-title|og:site_name)["']/i.test(tag),
    )
    .map(tag => /\bcontent=["']([^"']*)/i.exec(tag)?.[1])
  return [...named, /<title[^>]*>([^<]*)/i.exec(page)?.[1]].filter(Boolean)
}

async function refAt({ origin }, refs, signal) {
  const titles = titlesOf(await pageAt(origin, signal))
  return titles.map(title => refInTitle(title, refs)).find(Boolean) ?? null
}

async function listIn(folder, signal) {
  const change = content =>
    JSON.stringify(
      Object.fromEntries(
        JSON.parse(content)
          .filter(({ Reference: ref }) => REF.test(ref))
          .map(({ Reference: ref, SVG: svg }) => [ref, svg === 'Yes' ? 'svg' : 'webp']),
      ),
    )
  const path = await kept(join(folder, 'list.json'), `${SOURCE}/index.json`, {
    maxAge: LIST_AGE_MS,
    signal,
    change,
  })
  return JSON.parse(readFileSync(path, 'utf8'))
}

const knownIn = path => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return {}
  }
}

async function askPrivate(folder, addresses, refs, signal) {
  const path = join(folder, 'private.json')
  const known = existsSync(path) ? knownIn(path) : {}
  const isOld = ({ host }) => {
    const { at = 0, ref } = known[host] ?? {}
    return Date.now() - at > (ref ? FOUND_AGE_MS : HOUR_MS)
  }
  const old = addresses.filter(isOld)
  await Promise.all(
    old.map(async address => {
      const ref = await refAt(address, refs, signal).catch(() => known[address.host]?.ref ?? null)
      known[address.host] = { ref, at: Date.now() }
    }),
  )
  if (old.length) save(path, JSON.stringify(known))
  return Object.fromEntries(addresses.map(({ host }) => [host, known[host].ref]))
}

async function pictureOf(folder, ref, type, signal) {
  const path = await kept(join(folder, `${ref}.${type}`), `${SOURCE}/${type}/${ref}.${type}`, {
    signal,
  })
  const content = readFileSync(path)
  if (content.length > MOST_BYTES) throw new Error('This icon is too big.')
  const kind = type === 'svg' ? 'image/svg+xml' : 'image/webp'
  return {
    source: `data:${kind};base64,${content.toString('base64')}`,
    isPlain: type === 'svg' && isPlain(content.toString('utf8')),
  }
}

export async function iconsFor(folder, texts) {
  const links = linksIn(texts)
  const addresses = [
    ...new Map(
      links
        .map(parsed)
        .filter(Boolean)
        .map(one => [one.host, one]),
    ).values(),
  ]
  if (!addresses.length) return {}

  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    const signal = AbortSignal.timeout(WAIT_MS)
    const refs = await listIn(folder, signal)
    const byName = addresses.map(one => [one.host, refForHost(one.hostname, refs)])
    const named = Object.fromEntries(byName.filter(([, ref]) => ref))
    const unknown = addresses.filter(one => !named[one.host] && PRIVATE.test(one.hostname))
    const hosts = { ...named, ...(await askPrivate(folder, unknown, refs, signal)) }
    const shapes = links.flatMap(link => {
      const path = parsed(link)?.pathname ?? ''
      return SHAPES.filter(([pattern]) => pattern.test(path)).map(([, ref]) => ref)
    })
    const wanted = [...new Set([...Object.values(hosts), ...shapes])].filter(ref => refs[ref])
    const pictures = await Promise.all(
      wanted.map(async ref => [
        ref,
        await pictureOf(folder, ref, refs[ref], signal).catch(() => null),
      ]),
    )
    return { hosts, pictures: Object.fromEntries(pictures.filter(([, picture]) => picture)) }
  } catch {
    return {}
  }
}
