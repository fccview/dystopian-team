export type Picture = { path: string; width: number; height: number; alt: string }

export type Question = { blocks: string; options: string[] }

export type Message = {
  key?: string
  at: string
  from: string
  text: string
  where?: string
  ms?: number
  images?: Picture[]
  reactions?: Record<string, string[]>
  everyone?: boolean
  question?: Question
  withdrawn?: boolean
}

export type Thread = Message & {
  id: number
  section: string
  title: string
  solvedBy?: string
  replies: Message[]
}

export type Meme = {
  id: string
  name: string
  lines: number
  example: string[]
  captions?: string[]
}

export type Writing = {
  section?: string
  parent?: string
  isNew?: boolean
  stage?: 'write' | 'place' | 'name' | 'meme' | 'caption'
  meme?: Meme
  found?: Meme[]
  id?: number
  title?: string
  last?: string
  start?: string
  draft?: string
  round?: number
  isFilling?: boolean
}

export type Portrait = {
  path: string
  rows: { text: string; color: string; back: string }[][]
  info?: [string, string][]
  left?: string
  nickname?: string
}

export type Category = { name: string; about?: string; parent?: string }

export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

export type Minding = { since: string; nudged?: string; held?: string }

export type Member = { name: string; role?: string; insert?: string }

export type Tagging = { members: Member[]; index: number }

declare module 'claude-code' {
  interface PluginState {
    'dystopian-team': {
      threads: Shaped<Thread[]>
      section: string | null
      isWhole: boolean
      categories: Shaped<Category[]>
      order: string
      writing: Shaped<Writing | null>
      roles: Shaped<Record<string, string>>
      tagging: Shaped<Tagging | null>
      faces: Shaped<Record<string, Portrait>>
      online: Shaped<string[]>
      query: string
      picking: string | null
      sent: number
      told: Shaped<Record<string, string>>
      opened: number | null
      read: Shaped<Record<string, number>>
      users: Shaped<Record<string, string>>
      typed: Shaped<string[]>
      shouts: Shaped<Message[]>
      isShoutOpen: boolean
      shouting: Shaped<{ draft: string; round: number; isFilling: boolean } | null>
      minding: Shaped<Record<string, Minding>>
      webKey: string
      limits: Shaped<Limit[]>
    }
  }
}
