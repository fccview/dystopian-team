import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { canvas, drawPng, kindOf, pictureTag, widthOf } from './images.mjs'
import { kept } from './kept.mjs'

const LIST_URL = 'https://api.memegen.link/templates/'
const LAYOUT_URL = 'https://raw.githubusercontent.com/jacebrowning/memegen/main/templates'
const LIST_AGE_MS = 7 * 24 * 60 * 60_000
const ID = /^[\w-]+$/
const TOP_AND_BOTTOM = [{ anchor_y: 0 }, { anchor_y: 0.8 }]
const BOX = {
  style: 'upper',
  color: 'white',
  font: 'thick',
  anchor_x: 0,
  anchor_y: 0,
  angle: 0,
  scale_x: 1,
  scale_y: 0.2,
  align: 'center',
}

const FONTS = join(import.meta.dirname, 'vendor', 'fonts')
const MORE_FONTS = 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl'
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u
const NOT_LATIN = /[\p{Script=Greek}\p{Script=Cyrillic}]/u
const UNKNOWN =
  /[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Common}\p{Script=Inherited}]/u
const LEAST_SIDE = 800
const LEAST_SIZE = 9
const LINE = 1.15
const RULER = 100

const valueOf = text => {
  const bare = text.trim().replace(/^(['"])(.*)\1$/, '$2')
  return bare !== '' && !Number.isNaN(Number(bare)) ? Number(bare) : bare
}

export const layoutOf = yaml => {
  const [, block = ''] = /^text:\n((?:[ -].*\n?)*)/m.exec(yaml) ?? []
  const boxes = block
    .split(/^\s*- /m)
    .slice(1)
    .map(part =>
      Object.fromEntries(
        [...part.matchAll(/^\s*(\w+):[ ]*(.*)$/gm)].map(([, key, value]) => [key, valueOf(value)]),
      ),
    )
  return (boxes.length ? boxes : TOP_AND_BOTTOM).map(box => ({ ...BOX, ...box }))
}

const mock = text =>
  [...text.toLowerCase()]
    .map((letter, index) => (index % 2 ? letter.toUpperCase() : letter))
    .join('')
const STYLES = { upper: text => text.toUpperCase(), lower: text => text.toLowerCase(), mock }

export const memesIn = async folder => {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const path = await kept(join(folder, 'templates.json'), LIST_URL, { maxAge: LIST_AGE_MS })
  return JSON.parse(readFileSync(path, 'utf8')).filter(({ id }) => ID.test(id))
}

export const pictureOf = (folder, { id }) =>
  kept(join(folder, `${id}.jpg`), `https://api.memegen.link/images/${id}.jpg`)

const escape = text => text.replace(/[&<>"]/g, letter => `&#${letter.codePointAt(0)};`)

async function fontsFor(folder, text) {
  if (UNKNOWN.test(text))
    throw new Error('captions can only have Latin, Greek and Cyrillic letters, and emojis')
  const own = ['Anton-Regular.ttf', 'ComicNeue-Bold.ttf'].map(name => join(FONTS, name))
  const more = [
    EMOJI.test(text) && ['emoji.ttf', 'notoemoji/NotoEmoji%5Bwght%5D.ttf'],
    NOT_LATIN.test(text) && ['sans.ttf', 'notosans/NotoSans%5Bwdth,wght%5D.ttf'],
  ].filter(Boolean)
  const loaded = await Promise.all(
    more.map(([name, from]) => kept(join(folder, name), `${MORE_FONTS}/${from}`)),
  )
  return [...own, ...loaded].map(path => readFileSync(path))
}

const familyOf = ({ font }) =>
  font === 'comic' ? "'Comic Neue','Noto Sans','Noto Emoji'" : "Anton,'Noto Sans','Noto Emoji'"

const isDark = color => {
  const hex = /^#([\da-f]{6})/i.exec(color)?.[1]
  if (!hex) return color === 'black'
  return [0, 2, 4].reduce((sum, at) => sum + Number.parseInt(hex.slice(at, at + 2), 16), 0) < 306
}

function linesAt(size, words, space, width) {
  const zoom = size / RULER
  const lines = [{ words: [], width: 0 }]
  for (const word of words) {
    const last = lines.at(-1)
    const wider = last.width + (last.words.length ? space * zoom : 0) + word.width * zoom
    if (last.words.length && wider > width)
      lines.push({ words: [word.text], width: word.width * zoom })
    else Object.assign(last, { words: [...last.words, word.text], width: wider })
  }
  return lines
}

async function drawBox(box, W, H, fonts) {
  const width = box.scale_x * W * 0.96
  const height = box.scale_y * H
  const family = `font-family="${familyOf(box)}"`
  const measure = text =>
    widthOf(`<text ${family} font-size="${RULER}">${escape(text)}</text>`, fonts)
  const texts = box.text.split(/\s+/).filter(Boolean)
  const words = await Promise.all(texts.map(async text => ({ text, width: await measure(text) })))
  const space = (await measure('n n')) - (await measure('nn'))
  let size = Math.min(H / 8, height)
  const fits = lines =>
    lines.length * size * LINE <= height && lines.every(line => line.width <= width)
  let lines = linesAt(size, words, space, width)
  while (size > LEAST_SIZE && !fits(lines)) {
    size -= 1
    lines = linesAt(size, words, space, width)
  }

  const [anchor, x] = { left: ['start', -width / 2], right: ['end', width / 2] }[box.align] ?? [
    'middle',
    0,
  ]
  const color = /^(?:#[\da-f]{3,8}|[a-z]+)$/i.test(String(box.color)) ? box.color : 'white'
  const outline = isDark(color)
    ? ''
    : ` stroke="#000" stroke-width="${size * 0.13}" stroke-linejoin="round" paint-order="stroke"`
  const top = (-lines.length * size * LINE) / 2
  const drawn = lines.map(
    (line, index) =>
      `<text x="${x}" y="${top + (index + 0.84) * size * LINE}" text-anchor="${anchor}" ${family} font-size="${size}" fill="${color}"${outline}>${escape(line.words.join(' '))}</text>`,
  )
  const middle = [(box.anchor_x + box.scale_x / 2) * W, (box.anchor_y + box.scale_y / 2) * H]
  return `<g transform="translate(${middle.join(' ')}) rotate(${-box.angle})">${drawn.join('')}</g>`
}

export const drawMeme = async (folder, meme, captions, out) => {
  const image = await pictureOf(folder, meme)
  const layout = await kept(
    join(folder, `${meme.id}.yml`),
    `${LAYOUT_URL}/${meme.id}/config.yml`,
  ).then(
    path => readFileSync(path, 'utf8'),
    () => '',
  )
  const boxes = layoutOf(layout).flatMap((box, index) =>
    captions[index]?.trim()
      ? [{ ...box, text: (STYLES[box.style] ?? String)(captions[index].trim()) }]
      : [],
  )
  const from = readFileSync(image)
  const { width, height } = kindOf(from) ?? {}
  if (!width) throw new Error('the picture of this meme is broken')
  const zoom = Math.max(1, LEAST_SIDE / Math.max(width, height))
  const [W, H] = [width, height].map(side => Math.round(side * zoom))
  const fonts = await fontsFor(folder, boxes.map(box => box.text).join(' '))
  const drawn = await Promise.all(boxes.map(box => drawBox(box, W, H, fonts)))
  writeFileSync(out, await drawPng(canvas(W, H, pictureTag(from, W, H) + drawn.join('')), fonts))
}
