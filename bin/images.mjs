import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

import { Resvg, initWasm } from './vendor/resvg/index.mjs'

const VENDOR = join(import.meta.dirname, 'vendor')
const MOST_PIXELS = 100_000_000
const QUALITY = 80

let ready = null

const start = () =>
  (ready ??= initWasm(readFileSync(join(VENDOR, 'resvg', 'index_bg.wasm'))).catch(error => {
    ready = null
    throw error
  }))

function jpegSize(bytes) {
  let at = 2
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]
    if (marker === 0xff) {
      at += 1
      continue
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (isFrame) return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) }
    at += 2 + bytes.readUInt16BE(at + 2)
  }
  return null
}

function webpSize(bytes) {
  const kind = bytes.toString('latin1', 12, 16)
  if (kind === 'VP8X')
    return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 }
  if (kind === 'VP8 ')
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff }
  if (kind !== 'VP8L') return null
  const packed = bytes.readUInt32LE(21)
  return { width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1 }
}

function readKind(bytes) {
  if (bytes.length < 32) return null
  if (bytes.readUInt32BE(0) === 0x89504e47)
    return { type: 'png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { type: 'jpeg', ...jpegSize(bytes) }
  if (bytes.toString('latin1', 0, 4) === 'GIF8')
    return { type: 'gif', width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) }
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP')
    return { type: 'webp', ...webpSize(bytes) }
  return null
}

export function kindOf(bytes) {
  try {
    const kind = readKind(bytes)
    const isUsable = kind?.width > 0 && kind.height > 0 && kind.width * kind.height <= MOST_PIXELS
    return isUsable ? kind : null
  } catch {
    return null
  }
}

export const pictureTag = (bytes, width, height) =>
  `<image width="${width}" height="${height}" preserveAspectRatio="none" href="data:image/${kindOf(bytes).type};base64,${bytes.toString('base64')}"/>`

export const canvas = (width, height, inside) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${inside}</svg>`

const optionsFor = fonts =>
  fonts ? { font: { fontBuffers: fonts, defaultFontFamily: 'Anton' } } : undefined

export async function widthOf(text, fonts) {
  await start()
  const drawing = new Resvg(canvas(10, 10, text), optionsFor(fonts))
  try {
    return drawing.getBBox()?.width ?? 0
  } finally {
    drawing.free()
  }
}

async function render(svg, fonts, take) {
  await start()
  const drawing = new Resvg(svg, optionsFor(fonts))
  const image = drawing.render()
  try {
    return take(image)
  } finally {
    image.free()
    drawing.free()
  }
}

export const drawPng = (svg, fonts) => render(svg, fonts, image => Buffer.from(image.asPng()))

function scaled(bytes, side) {
  const { width, height } = kindOf(bytes)
  const zoom = Math.min(1, side / Math.max(width, height))
  const size = [width, height].map(one => Math.max(1, Math.round(one * zoom)))
  return { width: size[0], height: size[1] }
}

const isEmpty = pixels => {
  for (let at = 3; at < pixels.length; at += 4) if (pixels[at]) return false
  return true
}

export async function toPng(bytes, side) {
  const { width, height } = scaled(bytes, side)
  const svg = canvas(width, height, pictureTag(bytes, width, height))
  const png = await render(svg, null, image =>
    isEmpty(image.pixels) ? null : Buffer.from(image.asPng()),
  )
  return png && { png, width, height }
}

export async function toJpeg(bytes, side) {
  const { width, height } = scaled(bytes, side)
  const paper = `<rect width="${width}" height="${height}" fill="#fff"/>`
  const svg = canvas(width, height, paper + pictureTag(bytes, width, height))
  const data = await render(svg, null, image => Buffer.from(image.pixels))
  const encode = createRequire(import.meta.url)('./vendor/jpeg/encoder.cjs')
  return encode({ data, width, height }, QUALITY).data
}
