import { escape, html } from './html.mjs'

const FILE = String.raw`(?<![\w/.@-])(?:~?\/)?(?:[\w.@[\]()-]+\/)*[\w@[\]-][\w.@[\]-]*\.(?:tsx?|jsx?|mjs|cjs|json|ya?ml|sql|scss|css|html|md|sh|py|tf|txt|png|jsonl)(?::\d+(?:-\d+)?)?(?![\w/])`
const TRAILING = /[.,;:!?)\]]+$/
const REF = /^https?:\/\/(?:github\.com|codeberg\.org)\/[^/]+\/([^/]+)\/(pulls?|issues)\/(\d+)/
const LONGEST_LINK = 60

const KINDS = [
  ['ul', /^\s*[-*•]\s+/],
  ['ol', /^\s*\d+[.)]\s+/],
  ['quote', /^\s*>\s?/],
]

const markerOf = kind => KINDS.find(([name]) => name === kind)[1]

const kindOf = line => {
  if (line.trim() === '') return 'gap'
  return KINDS.find(([, pattern]) => pattern.test(line))?.[0] ?? 'p'
}

function tokensFor(names) {
  const parts = [
    String.raw`\x60[^\x60\n]+\x60`,
    String.raw`\*\*[^*\n]+\*\*`,
    String.raw`https?:\/\/[^\s<>"'\x60]+`,
    String.raw`(?<![\w/])@(?:${[...names, ''].join('|')}[\p{L}\p{N}_-]+)`,
    String.raw`\bthreads? #?\d+`,
    FILE,
  ]

  return new RegExp(`(${parts.join('|')})`, 'giu')
}

const namePattern = name =>
  `${name.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)}(?![\\p{L}\\p{N}_-])`

function external(url, label, kind) {
  const name = kind ? ` class="${kind}"` : ''
  const address = escape(url)
  return `<a${name} href="${address}" title="${address}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`
}

function link(found) {
  const url = found.replace(TRAILING, '')
  const rest = escape(found.slice(url.length))
  const [, repo, type, number] = REF.exec(url) ?? []

  if (repo) {
    return external(url, `${repo}#${number}`, type === 'issues' ? 'issue' : 'pr') + rest
  }

  const short = url.replace(/^https?:\/\/(www\.)?/, '')
  const label = short.length > LONGEST_LINK ? `${short.slice(0, 40)}...${short.slice(-15)}` : short
  return external(url, label) + rest
}

function groupLines(text) {
  return text.split('\n').reduce((groups, line) => {
    const kind = kindOf(line)
    const last = groups.at(-1)
    if (last?.kind === kind) last.lines.push(line)
    else groups.push({ kind, lines: [line] })
    return groups
  }, [])
}

export function textParts({ everyone, byId, user }) {
  const longNames = everyone
    .map(({ name }) => name)
    .filter(name => /\s/.test(name))
    .sort((one, two) => two.length - one.length)

  const tokens = tokensFor(longNames.map(namePattern))

  const threadLink = found => {
    const id = Number(/\d+$/.exec(found)[0])
    if (!byId.has(id)) return escape(found)
    return html`<a href="#thread-${id}" title="${escape(byId.get(id).title)}">${escape(found)}</a>`
  }

  const token = found => {
    if (found.startsWith('`')) return `<code>${escape(found.slice(1, -1))}</code>`
    if (found.startsWith('**')) return `<b>${inline(found.slice(2, -2))}</b>`
    if (/^https?:/i.test(found)) return link(found)
    if (/^@everyone$/i.test(found)) return `<b class="all">${escape(found)}</b>`
    if (found.startsWith('@')) return user(found.slice(1), found)
    if (/^threads? /i.test(found)) return threadLink(found)
    return /[./]/.test(found) ? `<code>${escape(found)}</code>` : escape(found)
  }

  const inline = text =>
    text
      .split(tokens)
      .map((part, index) => (index % 2 ? token(part) : escape(part)))
      .join('')

  const drawBlock = ({ kind, lines }) => {
    if (kind === 'gap') return ''
    if (kind === 'p') return `<p>${lines.map(inline).join('<br>')}</p>`
    const bare = lines.map(line => inline(line.replace(markerOf(kind), '')))
    if (kind === 'quote') return `<blockquote>${bare.join('<br>')}</blockquote>`
    const first = kind === 'ol' ? Number(/\d+/.exec(lines[0])[0]) : 1
    const start = first === 1 ? '' : ` start="${first}"`
    return `<${kind}${start}>${bare.map(line => `<li>${line}</li>`).join('')}</${kind}>`
  }

  const blocks = text => groupLines(text).map(drawBlock).join('')

  const codeBlock = text =>
    html`<div class="code"><b>Code:</b><pre>${escape(text.trim())}</pre></div>`

  const format = text =>
    text
      .split(/```(?:\w*\n)?([\s\S]*?)```/)
      .map((part, index) => (index % 2 ? codeBlock(part) : blocks(part)))
      .join('')

  return { inline, blocks, format }
}
