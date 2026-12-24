export type Routine = { work: string; times: number }

const OFTEN = 6
const SHOWN = 3

const COMMON = new Set(
  'awk basename bash break case cat cd chmod cp curl cut date diff dirname do done echo elif else env esac exit export false fi find for function grep head if in jq kill local ls mkdir mv printf ps pwd read return rg rm sed set sh sleep sort source tail tee test then touch tr true trap uniq unset wait wc which while xargs zsh'.split(
    ' ',
  ),
)
const GLANCES = new Set(['git status', 'git log'])
const LEADS = new Set(['do', 'then', 'else', 'if', 'elif', 'while', 'time', '!'])
const WITH_SCRIPT = new Set(['npx', 'npm', 'pnpm', 'yarn', 'bun', 'gh', 'docker'])
const LANGUAGES = new Set(['node', 'python', 'python3', 'ruby', 'tsx'])

const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2\b/g
const QUOTED = /'[^']*'|"(?:\\.|[^"\\])*"/g
const ENDS = /[;\n|&(){}`]+/
const OWN = /(\w+)\s*\(\)/g
const WORD = /^[a-z][\w:-]*$/
const SCRIPT = /[^/]+\.(?:[cm]?[jt]s|py|rb)$/

function workIn(part: string): string | null {
  const words = part.trim().split(/\s+/)
  while (words[0] && (LEADS.has(words[0]) || /^\w+=/.test(words[0]))) words.shift()
  const [first = '', ...rest] = words
  const program = first.split('/').at(-1) ?? ''
  if (!/^[a-z][\w.-]+$/.test(program) || COMMON.has(program)) return null
  if (LANGUAGES.has(program)) {
    const script = rest.map(one => SCRIPT.exec(one)?.[0]).find(Boolean)
    return `${program} ${script ?? 'scripts of your own'}`
  }
  const named = rest.filter(one => WORD.test(one)).slice(0, WITH_SCRIPT.has(program) ? 2 : 1)
  return [program, ...named].join(' ')
}

export function workOf(command: string): string[] {
  const own = new Set([...command.matchAll(OWN)].map(match => match[1]))
  const found = command
    .replace(HEREDOC, ' ')
    .replace(QUOTED, ' ')
    .split(ENDS)
    .filter(part => !/\b(?:bulletin|teams)\.mjs\b/.test(part))
    .flatMap(part => workIn(part) ?? [])
    .filter(work => !GLANCES.has(work) && !own.has(work.split(' ')[0]))
  return [...new Set(found)]
}

export function routinesIn(counts: Map<string, number> | undefined): Routine[] {
  return [...(counts ?? [])]
    .map(([work, times]) => ({ work, times }))
    .filter(({ times }) => times >= OFTEN)
    .sort((one, two) => two.times - one.times)
    .slice(0, SHOWN)
}
