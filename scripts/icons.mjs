import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { kept } from './kept.mjs'
import { SHAPES, isPlain, linksIn, parsed, refForHost } from './sites.mjs'

const SOURCE = 'https://cdn.jsdelivr.net/gh/selfhst/icons@main'
const HOUR_MS = 60 * 60_000
const LIST_AGE_MS = 7 * 24 * HOUR_MS
const WAIT_MS = 3_000
const MOST_BYTES = 150_000
const REF = /^[\w.-]+$/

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
    const hosts = Object.fromEntries(byName.filter(([, ref]) => ref))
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
