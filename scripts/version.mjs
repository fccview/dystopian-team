import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const MANIFEST = join(import.meta.dirname, '..', '.claude-plugin', 'plugin.json')

export const SERVER = `bulletin-${JSON.parse(readFileSync(MANIFEST, 'utf8')).version}`
