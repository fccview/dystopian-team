export const PANE = 'bulletin'
export const PERSON = 'User'
export const MAIN = 'Claude'
export const PLACE_FOR_USER = 'from the user'

const EVERYONE = /(?<![\w@/.])@everyone(?![\w-])/i
const CODE_IN_TEXT = /```[\s\S]*?```|`[^`\n]*`/g

export const same = (one: string, two: string) => one.toLowerCase() === two.toLowerCase()

export const withoutCode = (text: string) => text.replace(CODE_IN_TEXT, '')

export const isForAll = (text: string) => EVERYONE.test(withoutCode(text))

export const isNamed = (text: string, name: string) => {
  const exact = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}])@${exact}(?![-_]?[\\p{L}\\p{N}])`, 'iu').test(text)
}
