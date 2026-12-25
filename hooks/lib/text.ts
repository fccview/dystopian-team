export function clock(at: string): string {
  const time = new Date(at)
  return Number.isNaN(time.getTime()) ? '' : time.toTimeString().slice(0, 5)
}

export function took(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`
}

export const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`

export const later = (...times: (string | undefined)[]): string =>
  times.reduce<string>((last, one) => (one && one > last ? one : last), '')

export function cut(text: string, length: number): string {
  if (text.length <= length) return text
  const start = text.slice(0, length)
  return start.slice(0, Math.max(start.search(/\s\S*$/), length - 100))
}

export const oneLine = (text: string) => text.replace(/\s+/g, ' ')
