import { existsSync, renameSync, statSync, writeFileSync } from 'node:fs'

const WAIT_MS = 10_000

const load = async (url, signal = AbortSignal.timeout(WAIT_MS)) => {
  const response = await fetch(url, { signal, redirect: 'error' })
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

export const save = (path, content) => {
  const fresh = `${path}.${process.pid}.new`
  writeFileSync(fresh, content, { mode: 0o600 })
  renameSync(fresh, path)
}

export const kept = async (path, url, { maxAge = Infinity, signal, change = all => all } = {}) => {
  if (existsSync(path) && Date.now() - statSync(path).mtimeMs < maxAge) return path

  try {
    save(path, change(await load(url, signal)))
  } catch (error) {
    if (!existsSync(path)) throw error
  }

  return path
}
