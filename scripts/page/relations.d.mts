import type { Forum } from './forum.mjs'

type Person = { name: string }
type Crew = { boss?: Person; crew: Person[] }
type Relation = { kind: string; from: string; to: string; count: number }

export function relationsIn(forum: Forum, crews: Crew[]): Relation[]
