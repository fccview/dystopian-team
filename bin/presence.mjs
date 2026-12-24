import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const FRESH_MS = 45_000
const folder = join(homedir(), '.claude', 'bulletins', 'presence')

const namesIn = path => {
  try {
    const { at, names } = JSON.parse(readFileSync(path, 'utf8'))
    return Date.now() - at < FRESH_MS ? names.map(name => name.toLowerCase()) : []
  } catch {
    return []
  }
}

export const onlineIn = board => {
  const here = join(folder, board)
  return existsSync(here)
    ? [
        ...new Set(
          readdirSync(here)
            .filter(name => name.endsWith('.json'))
            .flatMap(name => namesIn(join(here, name))),
        ),
      ].sort()
    : []
}
