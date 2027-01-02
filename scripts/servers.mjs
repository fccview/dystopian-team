import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { folderFor, portIn } from './port.mjs'
import { newToken, readPhone, savePhone } from './phone.mjs'
import { SERVER, VERSION, isNewer } from './version.mjs'

const STARTING_TRIES = 50
const LEAVING_TRIES = 20

const portsFrom = first => Array.from({ length: 20 }, (_, index) => first + index)

export const PORTS = [...portsFrom(7337), ...portsFrom(7377)]
export const PHONE_PORTS = portsFrom(7357)

const pause = () => new Promise(done => setTimeout(done, 100))

const wantedFor = port => join(folderFor(port), 'bulletins', 'page.json')

export const isOutdated = () => {
  try {
    return isNewer(
      JSON.parse(readFileSync(wantedFor(portIn(process.env)), 'utf8')).version,
      VERSION,
    )
  } catch {
    return false
  }
}

const askForOurs = port => {
  const folder = join(folderFor(port), 'bulletins')
  const wanted = wantedFor(port)
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  writeFileSync(`${wanted}.${process.pid}`, JSON.stringify({ version: VERSION }), { mode: 0o600 })
  renameSync(`${wanted}.${process.pid}`, wanted)
}

const answerOn = async (port, run) => {
  try {
    const health = `http://127.0.0.1:${port}/health${run ? `/${run}` : ''}`
    const response = await fetch(health, { signal: AbortSignal.timeout(500) })
    return {
      text: await response.text(),
      id: response.headers.get('x-dystopian-port') ?? 'claude',
    }
  } catch (error) {
    return error.cause?.code === 'ECONNREFUSED' ? null : { text: '', id: '' }
  }
}

const isOurs = (answer, portId) => answer?.text === SERVER && answer.id === portId

const isServed = async (port, run, portId = portIn(process.env).id) => {
  const args = [join(import.meta.dirname, 'serve.mjs'), String(port), ...(run ? [run] : [])]
  spawn(process.execPath, args, {
    detached: true,
    stdio: 'ignore',
    cwd: homedir(),
    env: { ...process.env, DYSTOPIAN_PORT: portId },
  }).unref()

  for (let tries = 0; tries < STARTING_TRIES; tries++) {
    await pause()
    if (isOurs(await answerOn(port, run), portId)) return true
  }

  return false
}

const versionIn = answer => /^bulletin-(\d[\w.-]*)$/.exec(answer?.text ?? '')?.[1]

const isFreed = async port => {
  for (let tries = 0; tries < LEAVING_TRIES; tries++) {
    if ((await answerOn(port)) === null) return true
    await pause()
  }
  return false
}

export const serverPort = async ({
  ports = PORTS,
  start,
  isUpdate = false,
  port = portIn(process.env),
} = {}) => {
  const startServer = start ?? ((one, run) => isServed(one, run, port.id))
  const answers = await Promise.all(ports.map(one => answerOn(one)))
  const found = ports.flatMap((one, index) => {
    const answer = answers[index]
    const version = versionIn(answer)
    return version ? [{ port: one, version, id: answer?.id }] : []
  })
  const ours = found.filter(one => one.id === port.id)
  const running = ours.find(({ version }) => !isNewer(VERSION, version))
  if (running) return running.port
  if (isUpdate && !ours.length) return null

  askForOurs(port)
  const left = await Promise.all(ours.map(({ port: one }) => isFreed(one)))
  const freed = ours.filter((_, index) => left[index]).map(({ port: one }) => one)
  const free = isUpdate ? [] : ports.filter((_, index) => answers[index] === null)
  for (const one of [...freed, ...free]) if (await startServer(one)) return one

  return null
}

export const phonePort = async (board, port = portIn(process.env)) => {
  const { port: last, run: old, boards } = readPhone()
  const kept = board ? { ...boards, [board]: boards[board] ?? newToken() } : boards
  if (last && isOurs(await answerOn(last, old), port.id)) {
    savePhone({ port: last, run: old, boards: kept })
    return last
  }

  const run = newToken()
  savePhone({ port: last, run, boards: kept })
  for (let tries = 0; last && tries < LEAVING_TRIES && (await answerOn(last)) !== null; tries++)
    await pause()

  for (const one of new Set([last ?? PHONE_PORTS[0], ...PHONE_PORTS])) {
    if ((await answerOn(one)) !== null || !(await isServed(one, run, port.id))) continue
    savePhone({ port: one, run, boards: kept })
    return one
  }

  return null
}

export const updateServers = async () => {
  const port = portIn(process.env)
  await serverPort({ isUpdate: true, port })
  const { port: last, run } = readPhone()
  const answer = last ? await answerOn(last, run) : null
  const version = versionIn(answer)
  if (version && answer?.id === port.id && isNewer(VERSION, version))
    await phonePort(undefined, port)
}
