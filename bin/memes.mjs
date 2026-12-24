import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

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

const DRAW = `
ObjC.import('AppKit')
function run([given]) {
  const { source, out, boxes } = JSON.parse(given)
  const image = $.NSImage.alloc.initWithContentsOfFile(source)
  const from = image.representations.objectAtIndex(0)
  const zoom = Math.max(1, 800 / Math.max(from.pixelsWide, from.pixelsHigh))
  const W = Math.round(from.pixelsWide * zoom)
  const H = Math.round(from.pixelsHigh * zoom)
  const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, W, H, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0)
  $.NSGraphicsContext.setCurrentContext($.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep))
  image.drawInRect($.NSMakeRect(0, 0, W, H))
  const colorOf = name => {
    const hex = /^#([0-9a-f]{6})/i.exec(name)
    const [red, green, blue] = hex ? [0, 2, 4].map(at => parseInt(hex[1].slice(at, at + 2), 16) / 255) : ({ black: [0, 0, 0], yellow: [1, 1, 0], red: [1, 0, 0] }[name] ?? [1, 1, 1])
    return { color: $.NSColor.colorWithRedGreenBlueAlpha(red, green, blue, 1), isDark: red + green + blue < 1.2 }
  }
  for (const box of boxes) {
    const width = box.scale_x * W * 0.96
    const height = box.scale_y * H
    const { color, isDark } = colorOf(box.color)
    const style = $.NSMutableParagraphStyle.alloc.init
    style.setAlignment({ left: 0, right: 2 }[box.align] ?? 1)
    const traits = (size, isOutline) => {
      const all = $.NSMutableDictionary.alloc.init
      all.setObjectForKey($.NSFont.fontWithNameSize(box.font === 'comic' ? 'Comic Sans MS' : 'Impact', size), 'NSFont')
      all.setObjectForKey(style, 'NSParagraphStyle')
      all.setObjectForKey(color, 'NSColor')
      if (isOutline) {
        all.setObjectForKey($.NSColor.blackColor, 'NSStrokeColor')
        all.setObjectForKey($(12), 'NSStrokeWidth')
      }
      return all
    }
    const text = $(box.text)
    const heightAt = size => text.boundingRectWithSizeOptionsAttributes($.NSMakeSize(width, 100000), 1, traits(size)).size.height
    const widest = size => Math.max(...box.text.split(/\\s+/).map(word => $(word).sizeWithAttributes(traits(size)).width))
    let size = Math.min(H / 8, height)
    while (size > 9 && (heightAt(size) > height || widest(size) > width)) size -= 1
    const used = heightAt(size)
    $.NSGraphicsContext.saveGraphicsState
    const move = $.NSAffineTransform.transform
    move.translateXByYBy((box.anchor_x + box.scale_x / 2) * W, H - (box.anchor_y + box.scale_y / 2) * H)
    move.rotateByDegrees(box.angle)
    move.concat
    const place = $.NSMakeRect(-width / 2, -used / 2, width, used)
    if (!isDark) text.drawWithRectOptionsAttributes(place, 1, traits(size, true))
    text.drawWithRectOptionsAttributes(place, 1, traits(size, false))
    $.NSGraphicsContext.restoreGraphicsState
  }
  return rep.representationUsingTypeProperties(4, $()).writeToFileAtomically(out, true) ? 'done' : 'failed'
}
`

const load = async url => {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

const save = (path, content) => {
  const fresh = `${path}.${process.pid}.new`
  writeFileSync(fresh, content, { mode: 0o600 })
  renameSync(fresh, path)
}

const kept = async (path, url, maxAge = Infinity) => {
  if (existsSync(path) && Date.now() - statSync(path).mtimeMs < maxAge) return path

  try {
    save(path, await load(url))
  } catch (error) {
    if (!existsSync(path)) throw error
  }

  return path
}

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
  const path = await kept(join(folder, 'templates.json'), LIST_URL, LIST_AGE_MS)
  return JSON.parse(readFileSync(path, 'utf8')).filter(({ id }) => ID.test(id))
}

export const pictureOf = (folder, { id }) =>
  kept(join(folder, `${id}.jpg`), `https://api.memegen.link/images/${id}.jpg`)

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
  const { stdout, stderr } = spawnSync(
    'osascript',
    ['-l', 'JavaScript', '-e', DRAW, JSON.stringify({ source: image, out, boxes })],
    { encoding: 'utf8' },
  )
  if (stdout?.trim() !== 'done')
    throw new Error(`The meme could not be drawn: ${stderr?.trim().slice(0, 200)}`)
}
