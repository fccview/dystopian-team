#!/usr/bin/env node
import { execFile, spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'

import { GENDERS } from './faces.mjs'
import { MAX_FILE_BYTES, fileAt, saveUpload, teamFileAt } from './files.mjs'
import { memesIn, pictureOf } from './memes.mjs'
import { avatarsFor, faceFor, personStamp, stylesFor } from './person.mjs'
import { boardFor, boardsIn, cookieFor, readPhone } from './phone.mjs'
import { filesOfPorts, folderFor, portIn, portOfBoard } from './port.mjs'
import { onlineIn } from './presence.mjs'
import { PORTS, isOutdated } from './servers.mjs'
import { MANIFEST, SERVER } from './version.mjs'

const port = Number(process.argv[2])
const run = process.argv[3]
const IDLE_MS = 24 * 60 * 60_000
const ROUTE = /^\/([0-9a-f-]{36})(\/download)?$/
const IMAGE = /^\/([0-9a-f-]{36})\/image\/([0-9a-f-]{36}(?:\.thumb)?\.jpg)$/
const FILE = /^\/([0-9a-f-]{36})\/file\/([0-9a-f-]{36})\/([^/?]{1,400})$/
const TEAM_FILE = /^\/([0-9a-f-]{36})\/team-file\/([^/?]{1,400})\/([0-9a-f-]{36})\/([^/?]{1,400})$/
const UPLOAD = /^\/([0-9a-f-]{36})\/upload\?name=([^&]{1,600})$/
const LIVE = /^\/([0-9a-f-]{36})\/live$/
const ID = /^[0-9a-f-]{36}$/
const WAIT_MS = 20_000
const MAX_BYTES = 64 * 1024
const boardPort = portIn(process.env)
const portFolder = folderFor(boardPort)
const FOLDER = join(portFolder, 'bulletins')
const WEB = join(FOLDER, 'web')
const MEMES = join(FOLDER, 'memes')
const MEME = /^\/memes\/([\w-]+)\.jpg$/
const AVATARS = /^\/avatars\/(\d{1,10})\.json$/
const FACE = /^\/face\.json\?(.{1,2000})$/
const HOSTS = [`127.0.0.1:${port}`, `localhost:${port}`]
const HOST = /^[\w.-]+(?::\d+)?$/
const PHONE = /^\/p\/([\w-]{22})$/
const MONTH = 30 * 24 * 60 * 60

const HEADERS = {
  'x-dystopian-port': boardPort.id,
  'cache-control': 'no-store',
  'content-security-policy': `default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self' ${run ? 'ws: wss:' : HOSTS.map(host => `ws://${host}`).join(' ')}; frame-ancestors 'none'`,
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
}

const idle = setTimeout(() => process.exit(0), IDLE_MS)
const say = (response, status, text) =>
  response.writeHead(status, { ...HEADERS, 'content-type': 'text/plain; charset=utf-8' }).end(text)

const isHost = host => (run ? HOST.test(host ?? '') : HOSTS.includes(host))
const isOrigin = ({ origin, host }) =>
  origin === `http://${host}` || (!!run && origin === `https://${host}`)
const zipped = promisify(gzip)
const takesGzip = ({ headers }) =>
  (headers['accept-encoding'] ?? '').split(',').some(one => {
    const [name, weight = 'q=1'] = one.split(';').map(part => part.trim())
    return name === 'gzip' && Number(weight.slice(2)) > 0
  })

const mayOpen = ({ url, headers }) => {
  if (!run) return true
  const boards = boardsIn(headers.cookie)
  const board = /^\/([0-9a-f-]{36})(?:\/|$)/.exec(url)?.[1]
  return board ? boards.includes(board) : boards.length > 0
}

const letIn = (request, response, token) => {
  const board = boardFor(token)
  if (!board) return say(response, 403, 'This link is off. Open the forum on your computer again.')
  const secure = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
  response
    .writeHead(302, {
      ...HEADERS,
      location: `/${board}`,
      'set-cookie': `${cookieFor(board, token)}; Path=/; Max-Age=${MONTH}; HttpOnly; SameSite=Lax${secure}`,
    })
    .end()
}

const pathOf = board => join(FOLDER, `${board}.jsonl`)
const usageStamp = () =>
  statSync(join(FOLDER, 'usage.json'), { throwIfNoEntry: false })?.mtimeMs ?? 0
const teamStamp = () =>
  statSync(join(portFolder, 'forum-teams'), { throwIfNoEntry: false })?.mtimeMs ?? 0

const stampOf = board => {
  try {
    const { size, mtimeMs } = statSync(pathOf(board))
    return `${size}-${mtimeMs}-${usageStamp()}-${teamStamp()}-${personStamp(FOLDER)}-${onlineIn(board)}`
  } catch {
    return ''
  }
}

const make = args =>
  new Promise((done, failed) =>
    execFile(
      process.execPath,
      [join(import.meta.dirname, 'bulletin.mjs'), 'html', '--session', ...args],
      { maxBuffer: 512 * 1024 * 1024 },
      (error, stdout) => (error ? failed(error) : done(stdout)),
    ),
  )

const sockets = new Map()
const frame = text =>
  Buffer.concat([Buffer.from([0x81, Buffer.byteLength(text)]), Buffer.from(text)])
setInterval(() => {
  for (const [socket, seen] of sockets) {
    idle.refresh()
    const stamp = stampOf(seen.board)
    if (stamp === seen.stamp) continue
    seen.stamp = stamp
    socket.write(frame('changed'))
  }
}, 500)

const waiting = new Map()

const keep = board => {
  const letters = [...waiting.values()].filter(one => one.board === board).map(one => one.letter)
  const path = join(WEB, `${board}.json`)
  if (!letters.length) return rmSync(path, { force: true })
  mkdirSync(WEB, { recursive: true, mode: 0o700 })
  writeFileSync(`${path}.new`, JSON.stringify(letters), { mode: 0o600 })
  renameSync(`${path}.new`, path)
}

const pass = async (board, letter) => {
  const done = join(WEB, `${letter.id}.done`)
  waiting.set(letter.id, { board, letter })
  keep(board)

  try {
    for (
      const end = Date.now() + WAIT_MS;
      Date.now() < end;
      await new Promise(next => setTimeout(next, 150))
    ) {
      if (!existsSync(done)) continue

      try {
        return JSON.parse(readFileSync(done, 'utf8'))
      } catch {}
    }

    return null
  } finally {
    waiting.delete(letter.id)
    keep(board)
    rmSync(done, { force: true })
  }
}

const bytesOf = async (request, most) => {
  const chunks = []
  let size = 0

  for await (const chunk of request) {
    size += chunk.length
    if (size > most) return null
    chunks.push(chunk)
  }

  return Buffer.concat(chunks)
}

const nameOf = given => {
  try {
    return decodeURIComponent(given)
  } catch {
    return ''
  }
}

const takeUpload = async (request, response, name) => {
  const bytes = await bytesOf(request, MAX_FILE_BYTES)
  if (!bytes) return say(response, 413, 'A file has at most 10 MB.')
  const { id, name: saved } = saveUpload(FOLDER, nameOf(name), bytes)
  send(response, 'application/json', JSON.stringify({ id, name: saved }), 0)
}

const sendFile = (response, path, name) =>
  response
    .writeHead(200, {
      ...HEADERS,
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
    })
    .end(readFileSync(path))

const receive = async (request, response, board) => {
  const bytes = await bytesOf(request, MAX_BYTES)
  if (!bytes) return say(response, 413, 'The reply is too long.')

  let letter

  try {
    const { id, payload, signature } = JSON.parse(bytes.toString('utf8'))
    letter = { id, payload, signature }
  } catch {
    return say(response, 400, "Couldn't read the reply.")
  }

  if (
    !ID.test(letter.id) ||
    typeof letter.payload !== 'string' ||
    typeof letter.signature !== 'string' ||
    waiting.has(letter.id)
  )
    return say(response, 400, "Couldn't read the reply.")
  const answer = await pass(board, letter)
  if (!answer)
    return say(
      response,
      504,
      `Your ${portOfBoard(pathOf(board), process.env).name} session didn't answer, so nothing was posted. Check that it's open, then open this page again from the board.`,
    )
  if (answer.error) return say(response, 409, answer.error)
  say(response, 200, String(answer.post))
}

const send = (response, type, content, age = 86_400) =>
  response
    .writeHead(200, {
      ...HEADERS,
      'cache-control': `private, max-age=${age}`,
      'content-type': type,
    })
    .end(content)

const sendFace = (response, asked) => {
  try {
    const { name = '', role = '', gender, look, shuffle } = Object.fromEntries(asked)
    if (!GENDERS.includes(gender)) throw new Error('Pick a gender.')
    const given = { name, role, gender, look: look && JSON.parse(look), shuffle }
    send(response, 'application/json', JSON.stringify(faceFor(FOLDER, given)), 0)
  } catch (error) {
    say(response, 400, error.message)
  }
}

const sendMemes = async response => {
  const all = (await memesIn(MEMES))
    .filter(({ lines }) => lines > 0)
    .map(({ id, name, lines, keywords, example }) => ({
      id,
      name,
      lines,
      keywords,
      example: example.text,
    }))
  send(response, 'application/json', JSON.stringify(all), 600)
}

const sendMeme = async (response, id) => {
  const meme = (await memesIn(MEMES)).find(one => one.id === id)
  if (!meme) return say(response, 404, 'There is no such meme.')
  send(response, 'image/jpeg', readFileSync(await pictureOf(MEMES, meme)))
}

const server = createServer((request, response) => {
  if (!isHost(request.headers.host)) return say(response, 403, 'Not allowed.')
  if (run && request.url === `/health/${run}`) return say(response, 200, SERVER)
  const token = run && request.method === 'GET' && PHONE.exec(request.url)?.[1]
  if (token) return letIn(request, response, token)
  if (!mayOpen(request))
    return say(response, 403, 'Scan the code again from Settings on your computer.')

  if (request.method === 'POST') {
    const [, home, name] = UPLOAD.exec(request.url) ?? []
    const board = home ?? /^\/([0-9a-f-]{36})\/reply$/.exec(request.url)?.[1]
    const wanted = name ? 'application/octet-stream' : 'application/json'
    if (!board || !isOrigin(request.headers) || request.headers['content-type'] !== wanted)
      return say(response, 403, 'Not allowed.')
    if (!existsSync(join(FOLDER, `${board}.jsonl`)))
      return say(response, 404, "There's no bulletin here.")
    idle.refresh()
    const work = name ? takeUpload(request, response, name) : receive(request, response, board)
    return void work.catch(
      () => response.headersSent || say(response, 500, "Couldn't send the reply."),
    )
  }

  if (request.method !== 'GET') return say(response, 405, 'Not allowed.')
  if (request.url === '/health') return say(response, 200, SERVER)
  idle.refresh()
  if (request.url === '/emojis.json')
    return send(
      response,
      'application/json',
      readFileSync(join(import.meta.dirname, 'emojis.json')),
    )
  const set = AVATARS.exec(request.url)?.[1]
  if (set)
    return send(response, 'application/json', JSON.stringify(avatarsFor(FOLDER, Number(set))), 0)
  const face = FACE.exec(request.url)?.[1]
  if (face) return sendFace(response, new URLSearchParams(face))
  if (request.url === '/styles.json')
    return send(response, 'application/json', JSON.stringify(stylesFor(FOLDER)), 0)
  const meme = MEME.exec(request.url)?.[1]
  if (meme || request.url === '/memes.json')
    return void (meme ? sendMeme(response, meme) : sendMemes(response)).catch(
      () =>
        response.headersSent ||
        say(response, 502, "Couldn't load the memes. Check your connection and try again."),
    )
  const picture = IMAGE.exec(request.url)

  if (picture) {
    const path = join(FOLDER, 'pages', picture[1], picture[2])
    if (!existsSync(path)) return say(response, 404, 'There is no such image.')
    return response
      .writeHead(200, {
        ...HEADERS,
        'cache-control': 'private, max-age=86400, immutable',
        'content-type': 'image/jpeg',
      })
      .end(readFileSync(path))
  }

  const [, home, id, given] = FILE.exec(request.url) ?? []

  if (home) {
    const name = nameOf(given)
    const path = fileAt(FOLDER, home, id, name)
    return path ? sendFile(response, path, name) : say(response, 404, 'There is no such file.')
  }

  const shared = TEAM_FILE.exec(request.url)?.slice(1).map(nameOf)
  if (shared) {
    const path = teamFileAt(FOLDER, ...shared)
    return path
      ? sendFile(response, path, shared.at(-1))
      : say(response, 404, 'There is no such file.')
  }

  const [, board, isDownload] = ROUTE.exec(request.url) ?? []
  if (!board || !existsSync(join(FOLDER, `${board}.jsonl`)))
    return say(response, 404, "There's no bulletin here.")
  make([board, ...(isDownload ? [] : ['--link', `/${board}/download`])])
    .then(async stdout => {
      const isPacked = !!run && takesGzip(request)
      const body = isPacked ? await zipped(stdout, { level: 1 }) : stdout
      const name = `${
        /<title>([^<]*?) - /
          .exec(stdout)?.[1]
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-') || 'bulletin'
      }-${new Date().toISOString().slice(0, 10)}.html`
      response
        .writeHead(200, {
          ...HEADERS,
          'content-type': 'text/html; charset=utf-8',
          ...(run && { vary: 'accept-encoding' }),
          ...(isPacked && { 'content-encoding': 'gzip' }),
          ...(isDownload && { 'content-disposition': `attachment; filename="${name}"` }),
        })
        .end(body)
    })
    .catch(
      () =>
        response.headersSent || say(response, 500, "Couldn't make the page. Refresh to try again."),
    )
})

server.on('upgrade', (request, socket) => {
  const { host, 'sec-websocket-key': key } = request.headers
  const board = LIVE.exec(request.url)?.[1]
  if (
    !isHost(host) ||
    !isOrigin(request.headers) ||
    !mayOpen(request) ||
    !key ||
    !board ||
    !existsSync(pathOf(board))
  )
    return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
  const accept = createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64')
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  )
  sockets.set(socket, { board, stamp: stampOf(board) })
  socket.on('data', data => (data[0] & 15) === 8 && socket.end(Buffer.from([0x88, 0])))
  socket.on('error', () => socket.destroy())
  socket.on('close', () => sockets.delete(socket))
})
const CODE = [
  ...[
    'serve.mjs',
    'memes.mjs',
    'kept.mjs',
    'presence.mjs',
    'phone.mjs',
    'files.mjs',
    'minds.mjs',
    'person.mjs',
    'faces.mjs',
    'port.mjs',
    'servers.mjs',
  ].map(name => join(import.meta.dirname, name)),
  ...filesOfPorts,
  MANIFEST,
]
const codeStamp = () => CODE.map(path => statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0)
const started = codeStamp()
let last = started.join()
setInterval(() => {
  const now = codeStamp()
  const isSettled = now.join() === last
  last = now.join()
  if (!isSettled || last === started.join() || now.includes(0) || waiting.size) return
  for (const socket of sockets.keys()) socket.destroy()
  server.close(() => {
    spawn(process.execPath, [CODE[0], String(port), ...(run ? [run] : [])], {
      detached: true,
      stdio: 'ignore',
      cwd: homedir(),
    }).unref()
    process.exit(0)
  })
  server.closeAllConnections()
}, 2_000)
if (run)
  setInterval(() => {
    const { run: wanted, boards } = readPhone()
    if (wanted !== run) process.exit(0)
    for (const [socket, { board }] of sockets) if (!boards[board]) socket.destroy()
  }, 500)
if (!run && PORTS.includes(port))
  setInterval(() => !waiting.size && isOutdated() && process.exit(0), 500)
server.on('error', () => process.exit(1))
server.listen(port, run ? '0.0.0.0' : '127.0.0.1')
