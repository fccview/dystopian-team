import { createHash, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { PORT } from './port.mjs'

export type Door = {
  isShut: boolean
  keys: Set<string>
  asked: Set<string>
  forums: Map<string, () => Promise<object>>
}

const MOST_ASKED = 20

export const boardsFolder = () => join(homedir(), `.${PORT.id}`, 'bulletins')

const boardPath = (board: string) => join(boardsFolder(), `${board}.jsonl`)

export const signedPath = (board: string) => join(boardsFolder(), 'signed', `${board}.jsonl`)

const textOf = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '')

const linesOf = (path: string) => textOf(path).split('\n')

const parsed = (line: string): Record<string, unknown> => {
  try {
    return JSON.parse(line)
  } catch {
    return {}
  }
}

function digestsOf(lines: string[]): string[] {
  let digest = ''
  return lines.map(
    line => (digest = createHash('sha256').update(`${digest}\n${line}`).digest('hex')),
  )
}

const statement = (board: string, number: number, digest: string) =>
  `${board}\n${number}\n${digest}`

export function doorOf(): Door {
  const kept = globalThis as unknown as Record<symbol, Door | undefined>
  const at = Symbol.for('dystopian-team.door')
  return (kept[at] ??= { isShut: false, keys: new Set(), asked: new Set(), forums: new Map() })
}

export const codeOf = (publicKey: string) =>
  createHash('sha256').update(publicKey).digest('hex').slice(0, 16).match(/.{4}/g)!.join('-')

function publicKeyFrom(text: string) {
  try {
    const key = createPublicKey({ key: Buffer.from(text, 'base64'), type: 'spki', format: 'der' })
    const written = key.export({ type: 'spki', format: 'der' }).toString('base64')
    return key.asymmetricKeyType === 'ed25519' && written === text ? key : null
  } catch {
    return null
  }
}

export function isSigned(publicKey: string, text: string, signature: string): boolean {
  const key = publicKeyFrom(publicKey)
  return !!key && verify(null, Buffer.from(text), key, Buffer.from(signature, 'base64'))
}

export function makeKey() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  return {
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    sign: (text: string) => sign(null, Buffer.from(text), privateKey).toString('base64'),
  }
}

export function register(door: Door, publicKey: string): boolean {
  if (!door.isShut && publicKeyFrom(publicKey)) door.keys.add(publicKey)
  return door.keys.has(publicKey)
}

export function ask(door: Door, publicKey: string) {
  if (!publicKeyFrom(publicKey) || door.asked.has(publicKey)) return
  if (door.asked.size >= MOST_ASKED) door.asked.delete(door.asked.values().next().value!)
  door.asked.add(publicKey)
}

export function vouch(door: Door, code: string, voucher: string, signature: string): boolean {
  if (!door.keys.has(voucher) || !isSigned(voucher, `vouch\n${code}`, signature)) return false
  const found = [...door.asked].find(publicKey => codeOf(publicKey) === code)
  if (!found) return false
  door.asked.delete(found)
  door.keys.add(found)
  return true
}

export function signLine(
  board: string,
  key: string,
  signer: (text: string) => string,
  isRight: (line: Record<string, unknown>) => boolean,
): boolean {
  const lines = linesOf(boardPath(board))
  const index = lines.findIndex(line => parsed(line).key === key && isRight(parsed(line)))
  if (index < 0) return false
  const signature = signer(statement(board, index + 1, digestsOf(lines)[index]!))
  mkdirSync(dirname(signedPath(board)), { recursive: true, mode: 0o700 })
  appendFileSync(signedPath(board), `${JSON.stringify({ line: index + 1, signature })}\n`, {
    mode: 0o600,
  })
  return true
}

const checked = new Map<string, { asked: string[]; keys: string[] }>()

export function trustedKeys(board: string, publicKeys: Iterable<string>): string[] {
  const signers = [...publicKeys]
  const asked = [textOf(boardPath(board)), textOf(signedPath(board)), signers.join()]
  const known = checked.get(board)
  if (known && known.asked.every((one, index) => one === asked[index])) return known.keys
  const lines = asked[0]!.split('\n')
  const digests = digestsOf(lines)
  const keys = lines.map(line => parsed(line).key)
  const trusted = asked[1]!.split('\n').flatMap(entry => {
    const { line, signature } = parsed(entry) as { line?: number; signature?: string }
    const index = (line ?? 0) - 1
    const key = keys[index]
    if (typeof key !== 'string' || keys.indexOf(key) !== index || !signature) return []
    const text = statement(board, index + 1, digests[index]!)
    return signers.some(publicKey => isSigned(publicKey, text, signature)) ? [key] : []
  })
  checked.set(board, { asked, keys: trusted })
  return trusted
}
