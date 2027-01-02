import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

import { drawAlien } from './faces/aliens.mjs'
import { drawBlocks } from './faces/blocks.mjs'
import { drawCritter } from './faces/critters.mjs'
import { drawCyberpunk } from './faces/cyberpunk.mjs'
import { EXTRAS } from './faces/extras.mjs'
import { drawFantasy } from './faces/fantasy.mjs'
import { inGreens } from './faces/handheld.mjs'
import { drawHero } from './faces/heroes.mjs'
import { HAIRS, INK, SIDE, SKINS, canvas, hexMix, parse } from './faces/pixels.mjs'
import { drawRobot } from './faces/robots.mjs'
import { inPhosphor } from './faces/terminal.mjs'
import { drawUndead } from './faces/undead.mjs'
import { folderIn } from './port.mjs'
import { VERSION } from './version.mjs'

const NIGHT = '#1c1b22'
const NAME_COLORS = [
  '#e5786d',
  '#e0a458',
  '#b5bd68',
  '#5fb98e',
  '#4fb3bf',
  '#6c9ef8',
  '#a78bfa',
  '#e07ab8',
]
const SCALE = 8
const PNG_START = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

const BACK = {
  long: (box, [dark]) => {
    box(4, 6, 16, 15, dark)
    box(3, 9, 18, 11, dark)
  },
  wavy: (box, [dark, light]) => {
    box(3, 6, 18, 14, dark)
    for (const y of [9, 13, 17]) {
      box(2, y, 1, 2, dark)
      box(21, y, 1, 2, dark)
      box(3, y, 1, 2, light)
      box(20, y, 1, 2, light)
    }
  },
  bob: (box, [dark]) => {
    box(4, 5, 16, 12, dark)
    box(3, 9, 18, 7, dark)
  },
  ponytail: (box, [dark, light]) => {
    box(18, 4, 4, 3, dark)
    box(20, 6, 3, 11, dark)
    box(21, 8, 1, 7, light)
  },
  bun: (box, [dark, light]) => {
    box(9, 0, 6, 4, dark)
    box(10, 1, 2, 1, light)
  },
  afro: (box, [dark, light]) => {
    box(4, 1, 16, 14, dark)
    box(3, 3, 18, 10, dark)
    box(6, 0, 12, 1, dark)
    for (const [x, y] of [
      [6, 2],
      [11, 1],
      [16, 3],
      [4, 7],
      [19, 8],
    ])
      box(x, y, 1, 1, light)
  },
  braids: (box, [dark, light]) => {
    box(4, 5, 16, 8, dark)
    for (const x of [3, 18]) {
      box(x, 11, 3, 10, dark)
      for (const y of [12, 15, 18]) box(x + 1, y, 1, 1, light)
    }
  },
}

const FRONT = {
  long: (box, [dark, light]) => {
    box(6, 3, 12, 3, dark)
    box(5, 5, 14, 2, dark)
    box(5, 7, 2, 8, dark)
    box(17, 7, 2, 8, dark)
    box(8, 4, 5, 1, light)
    box(11, 6, 2, 1, dark)
  },
  wavy: (box, [dark, light]) => {
    box(6, 2, 12, 3, dark)
    box(4, 4, 16, 3, dark)
    box(4, 7, 3, 6, dark)
    box(17, 7, 3, 6, dark)
    box(14, 7, 3, 1, dark)
    box(7, 3, 6, 1, light)
    box(14, 5, 3, 1, light)
  },
  bob: (box, [dark, light]) => {
    box(6, 3, 12, 2, dark)
    box(5, 4, 14, 4, dark)
    box(5, 8, 2, 7, dark)
    box(17, 8, 2, 7, dark)
    box(7, 4, 7, 1, light)
  },
  ponytail: (box, [dark, light]) => {
    box(6, 3, 12, 3, dark)
    box(5, 5, 3, 4, dark)
    box(16, 5, 3, 3, dark)
    box(8, 6, 4, 1, dark)
    box(9, 4, 6, 1, light)
  },
  bun: (box, [dark, light]) => {
    box(6, 3, 12, 3, dark)
    box(5, 5, 2, 4, dark)
    box(17, 5, 2, 4, dark)
    box(8, 4, 4, 1, light)
  },
  afro: (box, [dark]) => {
    box(5, 4, 14, 3, dark)
    box(5, 7, 1, 3, dark)
    box(18, 7, 1, 3, dark)
  },
  braids: (box, [dark, light]) => {
    box(6, 3, 12, 3, dark)
    box(5, 5, 2, 7, dark)
    box(17, 5, 2, 7, dark)
    box(11, 3, 2, 3, light)
  },
  short: (box, [dark, light]) => {
    box(6, 3, 12, 3, dark)
    box(5, 4, 2, 5, dark)
    box(17, 4, 2, 5, dark)
    box(8, 3, 6, 1, light)
  },
  parted: (box, [dark, light]) => {
    box(7, 2, 11, 3, dark)
    box(5, 4, 14, 2, dark)
    box(5, 6, 2, 3, dark)
    box(17, 6, 2, 3, dark)
    box(12, 6, 5, 1, dark)
    box(10, 3, 6, 1, light)
    box(9, 4, 1, 2, light)
  },
  quiff: (box, [dark, light]) => {
    box(7, 1, 11, 3, dark)
    box(6, 3, 13, 3, dark)
    box(17, 6, 2, 3, dark)
    box(5, 5, 2, 4, dark)
    box(9, 1, 7, 1, light)
    box(8, 2, 3, 1, light)
  },
  messy: (box, [dark, light]) => {
    box(5, 3, 14, 4, dark)
    for (const [x, y] of [
      [5, 1],
      [8, 1],
      [11, 0],
      [14, 1],
      [18, 2],
    ])
      box(x, y, 2, 3, dark)
    box(4, 5, 2, 5, dark)
    box(18, 5, 2, 5, dark)
    for (const x of [7, 11, 15]) box(x, 7, 2, 1, dark)
    for (const [x, y] of [
      [8, 3],
      [12, 2],
      [15, 4],
    ])
      box(x, y, 2, 1, light)
  },
  curly: (box, [dark, light]) => {
    box(5, 2, 14, 4, dark)
    box(4, 4, 3, 6, dark)
    box(17, 4, 3, 6, dark)
    for (const x of [6, 10, 14]) box(x, 1, 3, 1, dark)
    for (const x of [8, 12, 15]) box(x, 6, 2, 1, dark)
    for (const [x, y] of [
      [6, 3],
      [9, 2],
      [12, 4],
      [15, 2],
      [17, 5],
    ])
      box(x, y, 1, 1, light)
  },
  fringe: (box, [dark, light]) => {
    box(6, 2, 12, 3, dark)
    box(5, 4, 14, 4, dark)
    box(5, 8, 2, 4, dark)
    box(17, 8, 2, 4, dark)
    box(8, 8, 3, 1, dark)
    box(7, 3, 6, 1, light)
    box(13, 5, 3, 1, light)
  },
  buzz: (box, [dark]) => {
    box(7, 3, 10, 2, dark)
    box(6, 4, 12, 2, dark)
    box(6, 6, 1, 2, dark)
    box(17, 6, 1, 2, dark)
  },
  bald: (box, [dark]) => {
    box(6, 8, 1, 3, dark)
    box(17, 8, 1, 3, dark)
  },
}

const BEARDS = {
  full: (box, [dark, light]) => {
    box(6, 12, 2, 5, dark)
    box(16, 12, 2, 5, dark)
    box(7, 14, 10, 4, dark)
    box(8, 18, 8, 1, dark)
    box(9, 17, 5, 1, light)
  },
  stubble: (box, _, [, shade]) => {
    box(7, 14, 10, 4, shade)
    box(6, 13, 1, 3, shade)
    box(17, 13, 1, 3, shade)
  },
  moustache: (box, [dark]) => {
    box(9, 14, 6, 1, dark)
    box(8, 15, 2, 1, dark)
    box(14, 15, 2, 1, dark)
  },
  goatee: (box, [dark]) => {
    box(9, 14, 6, 1, dark)
    box(9, 15, 1, 2, dark)
    box(14, 15, 1, 2, dark)
    box(9, 17, 6, 2, dark)
  },
}

const CLOTHES = {
  suit: box => {
    box(3, 20, 18, 4, '#23293a')
    box(9, 20, 6, 4, '#f2f2f4')
    box(8, 20, 1, 2, '#39425c')
    box(15, 20, 1, 2, '#39425c')
    box(11, 20, 2, 4, '#c23b3b')
  },
  blazer: (box, color) => {
    box(3, 20, 18, 4, '#3b3f4e')
    box(9, 20, 6, 4, color)
    box(8, 20, 1, 4, '#555b70')
    box(15, 20, 1, 4, '#555b70')
  },
  shirt: (box, color) => {
    box(3, 20, 18, 4, color)
    box(8, 20, 3, 1, '#f2f2f4')
    box(13, 20, 3, 1, '#f2f2f4')
    box(12, 21, 1, 3, '#f2f2f4')
  },
  tee: (box, color, skin) => {
    box(3, 20, 18, 4, color)
    box(9, 20, 6, 1, skin[1])
  },
  hoodie: (box, color) => {
    box(3, 20, 18, 4, color)
    box(6, 18, 3, 3, color)
    box(15, 18, 3, 3, color)
    box(10, 21, 1, 3, '#f2f2f4')
    box(13, 21, 1, 2, '#f2f2f4')
  },
  lanyard: box => {
    box(3, 20, 18, 4, '#5a6478')
    box(8, 20, 2, 2, '#e0a458')
    box(14, 20, 2, 2, '#e0a458')
    box(10, 22, 4, 2, '#f2f2f4')
  },
}

const ON_SKIN = ['freckles', 'wrinkles']

const MOUTHS = {
  smile: (box, skin, lip) => {
    box(10, 16, 4, 1, lip)
    box(9, 15, 1, 1, lip)
    box(14, 15, 1, 1, lip)
  },
  flat: (box, skin, lip) => box(10, 16, 4, 1, lip),
  grin: (box, skin, lip) => {
    box(9, 15, 6, 1, lip)
    box(10, 16, 4, 1, '#ffffff')
    box(10, 17, 4, 1, lip)
  },
  smirk: (box, skin, lip) => {
    box(10, 16, 4, 1, lip)
    box(14, 15, 1, 1, lip)
  },
}

function drawClassic({
  gender,
  skin: tone,
  hair,
  hairColor,
  beard,
  clothes,
  mouth = 'smile',
  eyes = '#3a2a1e',
  brows = 'soft',
  extras = [],
  color,
  isSmall,
  isGlancing,
}) {
  const { cells, box } = canvas()
  const skin = SKINS[tone]
  const shades = HAIRS[hairColor]
  const isFeminine = gender === 'female'
  box(0, 0, SIDE, SIDE, color)
  BACK[hair]?.(box, shades)
  box(9, 17, 6, 4, skin[1])
  box(7, 4, 10, 1, skin[0])
  box(6, 5, 12, 11, skin[0])
  box(7, 16, 10, 1, skin[0])
  if (gender === 'male') box(7, 17, 10, 1, skin[0])
  else box(8, 17, 8, 1, skin[0])
  box(5, 10, 1, 3, skin[0])
  box(18, 10, 1, 3, skin[0])
  box(17, 12, 1, 4, skin[1])
  CLOTHES[clothes](box, hexMix(color, '#ffffff', 0.35), skin)
  BEARDS[beard]?.(box, shades, skin)

  for (const x of [8, 14]) {
    box(x, 10, 2, 2, isSmall ? skin[0] : '#ffffff')
    box(
      isGlancing ? x : x + 1,
      10,
      1,
      2,
      isSmall ? (tone === 4 ? '#ffffff' : hexMix(eyes, INK, 0.45)) : eyes,
    )
  }

  const brow = hair === 'bald' || hairColor === 'white' ? '#6b6b73' : shades[0]

  if (isFeminine) {
    box(7, 9, 3, 1, INK)
    box(14, 9, 3, 1, INK)
    box(8, 8, 2, 1, brow)
    box(14, 8, 2, 1, brow)
  } else {
    box(7, 8, 3, 1, brow)
    box(14, 8, 3, 1, brow)
  }

  if (brows === 'stern') {
    box(10, 9, 1, 1, brow)
    box(13, 9, 1, 1, brow)
  }
  if (brows === 'raised') {
    box(14, 8, 3, 1, skin[0])
    box(14, 7, 3, 1, brow)
  }
  box(12, 12, 1, 2, skin[1])
  box(11, 13, 1, 1, skin[1])
  for (const one of extras) if (ON_SKIN.includes(one)) EXTRAS[one](box, skin)
  MOUTHS[mouth](box, skin, isFeminine ? '#b5424f' : tone >= 3 ? '#3f1f18' : '#84453b')
  FRONT[hair]?.(box, shades)
  extras.filter(one => !ON_SKIN.includes(one)).forEach(one => EXTRAS[one](box, skin))
  return cells
}

function png(cells, scale) {
  const side = SIDE * scale
  const raw = Buffer.alloc((side * 3 + 1) * side)
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++)
      raw.set(
        parse(cells[Math.floor(y / scale) * SIDE + Math.floor(x / scale)]),
        y * (side * 3 + 1) + 1 + x * 3,
      )

  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const size = Buffer.alloc(4)
    const sum = Buffer.alloc(4)
    size.writeUInt32BE(data.length)
    sum.writeUInt32BE(crc32(body))
    return Buffer.concat([size, body, sum])
  }

  const head = Buffer.alloc(13)
  head.writeUInt32BE(side, 0)
  head.writeUInt32BE(side, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export const GENDERS = ['female', 'male', 'neutral']

const STYLES = {
  female: {
    hair: ['long', 'wavy', 'bob', 'ponytail', 'bun', 'afro', 'braids', 'curly'],
    beard: [null],
    extras: [
      [],
      [],
      ['glasses'],
      ['earrings'],
      ['earrings'],
      ['freckles'],
      ['headphones'],
      ['cap'],
    ],
  },
  male: {
    hair: ['short', 'parted', 'quiff', 'messy', 'curly', 'buzz', 'bald', 'fringe'],
    beard: [null, null, null, 'stubble', 'full', 'moustache', 'goatee'],
    extras: [[], [], ['glasses'], ['earring'], ['shades'], ['freckles'], ['headphones'], ['cap']],
  },
  neutral: {
    hair: ['fringe', 'messy', 'curly', 'short', 'bob', 'buzz'],
    beard: [null],
    extras: [[], [], ['glasses'], ['earring'], ['shades'], ['freckles'], ['headphones'], ['cap']],
  },
}

const EYES = ['#3a2a1e', '#3a2a1e', '#2f6fb0', '#2f7a4f', '#4a6b8a']
const LIGHT_HAIR = [
  'black',
  'brown',
  'chestnut',
  'ginger',
  'blond',
  'blond',
  'grey',
  'blue',
  'pink',
  'green',
]
const DARK_HAIR = ['black', 'black', 'black', 'brown', 'brown', 'chestnut', 'grey', 'blue', 'pink']
const OUTFITS = [
  [/\b(cto|ceo|chief)\b/i, 'suit'],
  [/\bjunior\b/i, 'hoodie'],
  [/\bsenior\b/i, 'shirt'],
  [/\b(owner|manager|master)\b/i, 'lanyard'],
  [/\b(lead|coordinator)\b/i, 'blazer'],
]

const hash = text =>
  [...text.toLowerCase()].reduce(
    (sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 16_777_619) >>> 0,
    2_166_136_261,
  )
const pick = (name, part, options) =>
  options[
    createHash('sha256').update(`${name.toLowerCase()} ${part}`).digest().readUInt32BE() %
      options.length
  ]

export const clothesFor = (role = '') => OUTFITS.find(([words]) => words.test(role))?.[1] ?? 'tee'

export function lookFor(name, gender = 'neutral', role = '') {
  const style = STYLES[gender]
  const skin = pick(
    name,
    'skin',
    SKINS.map((_, index) => index),
  )
  const beard = pick(name, 'beard', style.beard)
  return {
    skin,
    hair: pick(name, 'hair', style.hair),
    hairColor: pick(name, 'hair colour', skin === 0 || skin === 5 ? LIGHT_HAIR : DARK_HAIR),
    ...(beard && { beard }),
    clothes: clothesFor(role),
    mouth: pick(name, 'mouth', Object.keys(MOUTHS)),
    eyes: pick(name, 'eyes', EYES),
    brows: pick(name, 'brows', ['soft', 'soft', 'stern', 'raised']),
    extras: pick(name, 'extras', style.extras),
  }
}

const PEOPLE = [
  ['female', 4],
  ['male', 2],
  ['neutral', 0],
  ['female', 3, 'older'],
  ['male', 4],
  ['female', 1],
  ['male', 5, 'older'],
  ['neutral', 3],
  ['female', 2],
  ['male', 3],
  ['female', 5],
  ['neutral', 4],
  ['male', 1],
  ['female', 0, 'older'],
  ['male', 4, 'older'],
  ['neutral', 2],
]

export function looksFor(seed, set) {
  const used = { female: 0, male: 0, neutral: 0 }
  return PEOPLE.map(([gender, skin, age], index) => {
    const name = `${seed} ${set} ${index}`
    const { hair, extras } = STYLES[gender]
    const first = pick(
      `${seed} ${set}`,
      gender,
      hair.map((_, place) => place),
    )
    const colors = [0, 5].includes(skin) ? LIGHT_HAIR : DARK_HAIR
    const worn = pick(name, 'extras', extras)
    return {
      gender,
      look: {
        ...lookFor(name, gender),
        skin,
        hair: hair[(first + used[gender]++) % hair.length],
        hairColor: pick(
          name,
          'hair colour',
          age ? ['grey', 'white'] : colors.filter(one => one !== 'grey'),
        ),
        clothes: pick(name, 'clothes', ['shirt', 'tee', 'hoodie', 'blazer']),
        extras: age ? [...worn.filter(one => one !== 'freckles'), 'wrinkles'] : worn,
      },
    }
  })
}

const CHOICES = {
  skin: SKINS.map((_, index) => index),
  hair: Object.keys(FRONT),
  hairColor: Object.keys(HAIRS),
  beard: [null, ...Object.keys(BEARDS)],
  clothes: Object.keys(CLOTHES),
  mouth: Object.keys(MOUTHS),
  brows: ['soft', 'stern', 'raised'],
}

export const FACE_PARTS = {
  ...CHOICES,
  skin: SKINS.map(([color]) => color),
  hairColor: Object.fromEntries(Object.entries(HAIRS).map(([name, [, light]]) => [name, light])),
  extras: Object.keys(EXTRAS).filter(one => one !== 'crown'),
}

export function problemWith(look) {
  const wrong = Object.entries(CHOICES).find(
    ([part, options]) => !options.includes(look[part] ?? (part === 'beard' ? null : undefined)),
  )
  if (wrong) return `${wrong[0]} is one of: ${wrong[1].map(one => one ?? 'null').join(', ')}.`
  if (!/^#[0-9a-f]{6}$/i.test(look.eyes)) return 'eyes is a colour such as #3a2a1e.'
  if (!Array.isArray(look.extras) || look.extras.some(one => !Object.hasOwn(EXTRAS, one)))
    return `extras is a list of: ${Object.keys(EXTRAS).join(', ')}.`
  const unknown = Object.keys(look).find(
    part => ![...Object.keys(CHOICES), 'eyes', 'extras'].includes(part),
  )
  return unknown
    ? `There is no part called ${unknown}. The parts are: ${[...Object.keys(CHOICES), 'eyes', 'extras'].join(', ')}.`
    : null
}

const KNOWN_BLOCKS = {
  0: 0x20,
  1: 0x1cea8,
  2: 0x1ceab,
  3: 0x1fb82,
  5: 0x2598,
  10: 0x259d,
  15: 0x2580,
  20: 0x1fbe6,
  40: 0x1fbe7,
  63: 0x1fb85,
  64: 0x1cea3,
  80: 0x2596,
  85: 0x258c,
  90: 0x259e,
  95: 0x259b,
  128: 0x1cea0,
  160: 0x2597,
  165: 0x259a,
  170: 0x2590,
  175: 0x259c,
  192: 0x2582,
  240: 0x2584,
  245: 0x2599,
  250: 0x259f,
  252: 0x2586,
  255: 0x2588,
}
const FIRST_OCTANT = 0x1cd00

const OCTANTS = Array.from({ length: 256 }, (_, bits) => bits).reduce(
  ({ glyphs, next }, bits) =>
    KNOWN_BLOCKS[bits]
      ? { glyphs: [...glyphs, String.fromCodePoint(KNOWN_BLOCKS[bits])], next }
      : { glyphs: [...glyphs, String.fromCodePoint(next)], next: next + 1 },
  { glyphs: [], next: FIRST_OCTANT },
).glyphs

const distance = (one, two) =>
  parse(one).reduce((sum, value, index) => sum + (value - parse(two)[index]) ** 2, 0)

const pairOf = pixels => {
  const colors = [...new Set(pixels)]
  const pairs = colors.flatMap((one, index) => colors.slice(index).map(two => [one, two]))
  const cost = ([one, two]) =>
    pixels.reduce((sum, pixel) => sum + Math.min(distance(pixel, one), distance(pixel, two)), 0)
  return pairs.reduce((best, pair) => (cost(pair) < cost(best) ? pair : best))
}

const CROP = 2

function glyphRows(cells) {
  const side = SIDE - CROP * 2
  return Array.from({ length: side / 4 }, (_, row) =>
    Array.from({ length: side / 2 }, (_, column) => {
      const pixels = Array.from(
        { length: 8 },
        (_, index) =>
          cells[(CROP + row * 4 + Math.floor(index / 2)) * SIDE + CROP + column * 2 + (index % 2)],
      )
      const [back, front] = pairOf(pixels)
      const bits = pixels.reduce(
        (sum, pixel, index) =>
          sum + (back !== front && distance(pixel, front) < distance(pixel, back) ? 1 << index : 0),
        0,
      )
      return { text: OCTANTS[bits], color: front, back }
    }).reduce((runs, cell) => {
      const last = runs.at(-1)
      return last && last.color === cell.color && last.back === cell.back
        ? [...runs.slice(0, -1), { ...last, text: last.text + cell.text }]
        : [...runs, cell]
    }, []),
  )
}

const backgroundOf = name => hexMix(NAME_COLORS[hash(name) % NAME_COLORS.length], NIGHT, 0.35)

const DRAWN = {
  classic: drawClassic,
  fantasy: drawFantasy,
  blocks: drawBlocks,
  handheld: look => inGreens(drawClassic(look), look.color),
  robots: drawRobot,
  cyberpunk: look => drawCyberpunk(look, drawClassic),
  heroes: drawHero,
  undead: look => drawUndead(look, drawClassic),
  critters: look => drawCritter(look, drawClassic),
  aliens: look => drawAlien(look, drawClassic),
  terminal: look => inPhosphor(drawClassic(look), look),
}

export const MIXED = 'mixed'

export const DRAWN_STYLES = Object.keys(DRAWN)

export const FACE_STYLES = [...DRAWN_STYLES, MIXED]

const drawOf = (name, style) =>
  createHash('sha256').update(`${name.toLowerCase()} ${style}`).digest('hex')

export const styleOf = (name, style = 'classic') =>
  style === MIXED
    ? DRAWN_STYLES.reduce((best, one) => (drawOf(name, one) > drawOf(name, best) ? one : best))
    : style

const draw = (name, gender, look, style, more = {}) =>
  DRAWN[styleOf(name, style)]({ ...look, gender, color: backgroundOf(name), ...more })

export const textFace = (name, gender, look, style) =>
  glyphRows(draw(name, gender, look, style, { isSmall: true }))

export const pictureFace = (name, gender, look, style, scale = SCALE) =>
  png(draw(name, gender, look, style), scale)

const shortHash = text => createHash('sha256').update(text).digest('hex').slice(0, 24)

const sourceStamp = () => {
  const parts = join(import.meta.dirname, 'faces')
  const sources = [
    join(import.meta.dirname, 'faces.mjs'),
    ...readdirSync(parts)
      .sort()
      .map(name => join(parts, name)),
  ]
  return shortHash(Buffer.concat(sources.map(path => readFileSync(path))))
}

let stamp = ''

const isWholePicture = bytes =>
  bytes.subarray(0, 8).equals(PNG_START) && bytes.subarray(-8, -4).toString('latin1') === 'IEND'

const readKept = path => {
  try {
    const bytes = readFileSync(path)
    return isWholePicture(bytes) ? bytes : null
  } catch {
    return null
  }
}

const replaceFile = (path, bytes) => {
  writeFileSync(`${path}.${process.pid}`, bytes, { mode: 0o600 })
  renameSync(`${path}.${process.pid}`, path)
}

const dropWhere = (folder, isOld) => {
  for (const name of readdirSync(folder).filter(isOld))
    rmSync(join(folder, name), { recursive: true, force: true })
}

const drawnOnce = (folder, kind, face, make) => {
  stamp ||= `${VERSION}-${sourceStamp()}`
  const drawn = join(folder, 'drawn')
  const current = join(drawn, stamp)
  const owner = `${kind}-${shortHash(face[0])}-`
  const file = `${owner}${shortHash(JSON.stringify(face))}.png`
  const path = join(current, file)
  const kept = readKept(path)
  if (kept) return kept
  const bytes = make(...face)
  try {
    mkdirSync(current, { recursive: true, mode: 0o700 })
    dropWhere(drawn, one => one !== stamp)
    dropWhere(current, one => one.startsWith(owner) && !one.startsWith(file))
    replaceFile(path, bytes)
  } catch {}
  return bytes
}

const glancing = (name, gender, look, style) =>
  png(draw(name, gender, look, style, { isGlancing: true }), SCALE)

export const glanceFace = (...face) =>
  drawnOnce(join(folderIn(process.env), 'bulletins', 'faces'), 'glance', face, glancing)

export function saveFace(folder, ...face) {
  const bytes = drawnOnce(folder, 'face', face, pictureFace)
  const path = join(folder, `${shortHash(bytes)}.png`)
  if (existsSync(path)) return path
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  replaceFile(path, bytes)
  return path
}
