type Icon = { source: string; isPlain?: boolean }

type TextOptions = {
  everyone: { name: string }[]
  byId: Map<number, { title: string }>
  tagged: (name: string, found: string) => string
  icons?: { hosts: Record<string, string>; pictures: Record<string, Icon> }
}

export function textParts(options: TextOptions): {
  inline: (text: string) => string
  format: (text: string) => string
}
