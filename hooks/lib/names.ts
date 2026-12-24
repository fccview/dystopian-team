export const PANE = 'bulletin'
export const PERSON = 'User'
export const MAIN = 'Claude'
export const PLACE_FOR_USER = 'from the user'

const EVERYONE = /(?<![\w@/.])@everyone(?![\w-])/i
const CODE_IN_TEXT = /```[\s\S]*?```|`[^`\n]*`/g

export const same = (one: string, two: string) => one.toLowerCase() === two.toLowerCase()

export const isForAll = (text: string) => EVERYONE.test(text.replace(CODE_IN_TEXT, ''))

export const isNamed = (text: string, name: string) =>
  text.toLowerCase().includes(`@${name.toLowerCase()}`)
