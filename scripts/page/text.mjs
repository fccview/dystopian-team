import { refOf } from '../sites.mjs'
import { escape, html } from './html.mjs'

const FILE = String.raw`(?<![\w/.@-])(?:~?\/)?(?:[\w.@[\]()-]+\/)*[\w@[\]-][\w.@[\]-]*\.(?:tsx?|jsx?|mjs|cjs|json|ya?ml|sql|scss|css|html|md|sh|py|tf|txt|png|jsonl)(?::\d+(?:-\d+)?)?(?![\w/])`
const TRAILING = /[.,;:!?)\]]+$/
const NUMBERED = /\/([^/]+)(?:\/-)?\/(pulls?|issues|discussions|merge_requests)\/(\d+)(?:\/|$)/
const COMMIT = /\/([^/]+)(?:\/-)?\/commit\/([\da-f]{7})[\da-f]*(?:\/|$)/
const TICKET = /^\/browse\/([A-Z][A-Z\d_]+-\d+)/
const LONGEST_LINK = 60
const LONGEST_TITLE = 25
const NOT_THREADS =
  'prs?|pull requests?|mrs?|merge requests?|issues?|tickets?|bugs?|discussions?|questions?|posts?|repl(?:y|ies)|messages?|steps?|items?|numbers?'

const HEADING = /^#{1,6}\s+(.+?)\s*#*$/
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/
const QUOTE = /^\s*>\s?/
const ITEM = /^(\s*)([-*•]|\d+[.)])\s+/
const DIVIDER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/

const isBlank = line => line.trim() === ''
const indentOf = line => /^\s*/.exec(line)[0].length

const itemIn = line => {
  const found = RULE.test(line) ? null : ITEM.exec(line)
  if (!found) return null
  const [marker, { length: indent }, sign] = found
  return { marker, indent, number: /^\d/.test(sign) ? Number.parseInt(sign, 10) : null }
}

const isTable = (line, next) => line.includes('|') && DIVIDER.test(next ?? '')

const cellsOf = line =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|(?=(?:[^`]*`[^`]*`)*[^`]*$)/)
    .map(cell => cell.trim().replaceAll('\\|', '|'))

const lengthOf = (lines, isInside) => {
  const end = lines.findIndex((line, index) => !isInside(line, index))
  return end === -1 ? lines.length : end
}

function itemLength(lines, first) {
  const isNumbered = first.number !== null

  const isInside = (line, index) => {
    if (index === 0) return true
    if (isBlank(line)) {
      const next = lines.slice(index).find(one => !isBlank(one))
      return next !== undefined && indentOf(next) > first.indent
    }
    if (indentOf(line) > first.indent) return true
    const item = itemIn(line)
    return isNumbered && item?.number === null && !isBlank(lines[index - 1])
  }

  return lengthOf(lines, isInside)
}

function takeList(lines) {
  const { number, indent } = itemIn(lines[0])
  const items = []
  let used = 0

  for (;;) {
    const gap = lines.slice(used).findIndex(line => !isBlank(line))
    const start = used + Math.max(gap, 0)
    const item = gap === -1 ? null : itemIn(lines[start])
    const isNext = item && item.indent <= indent && (item.number === null) === (number === null)
    if (!isNext) return { items, used, isNumbered: number !== null }

    const length = itemLength(lines.slice(start), item)
    const [head, ...rest] = lines.slice(start, start + length)
    const edge = Math.min(...rest.filter(line => !isBlank(line)).map(indentOf))
    items.push({
      number: item.number,
      head: head.slice(item.marker.length),
      rest: rest.map(line => line.slice(edge)),
    })
    used = start + length
  }
}

function tokensFor(names) {
  const parts = [
    String.raw`\x60[^\x60\n]+\x60`,
    String.raw`\[[^\]\n]+\]\(https?:\/\/(?:[^\s()]|\([^\s()]*\))+\)`,
    String.raw`\*\*[^*\n]+\*\*`,
    String.raw`~~[^~\n]+~~`,
    String.raw`(?<![^\s(])\*(?=[\p{L}\p{N}])[^*\n]*(?<=\S)\*(?=$|[\s,;:!?)"']|\.(?!\w))`,
    String.raw`https?:\/\/[^\s<>"'\x60]+`,
    String.raw`(?<![\w/])@(?:${[...names, ''].join('|')}[\p{L}\p{N}_-]+)`,
    String.raw`\bthreads? #?\d+(?![\w-])`,
    String.raw`(?<![\p{L}\p{N}_/#&-])(?<!\b(?:${NOT_THREADS})\s)#\d+(?![\w-])`,
    FILE,
  ]

  return new RegExp(`(${parts.join('|')})`, 'giu')
}

const namePattern = name =>
  `${name.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)}(?![\\p{L}\\p{N}_-])`

const iconName = ref => `site-${ref.replace(/[^\w-]/g, '_')}`

export function iconStyles({ pictures = {} } = {}) {
  return Object.entries(pictures).map(([ref, { source, isPlain }]) =>
    isPlain
      ? `.${iconName(ref)}::before{background:var(--ink-soft);mask:url(${source}) center/contain no-repeat}`
      : `.${iconName(ref)}::before{background:url(${source}) center/contain no-repeat}`,
  )
}

function labelOf(url, hasIcon) {
  const path = url.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '')
  const [, ticket] = TICKET.exec(path) ?? []
  if (ticket) return ticket
  const [, project, kind, number] = NUMBERED.exec(path) ?? []
  if (number) return `${project}${kind === 'merge_requests' ? '!' : '#'}${number}`
  const [, repo, commit] = COMMIT.exec(path) ?? []
  if (commit) return `${repo}@${commit}`
  const isDeep = hasIcon && /^\/[^/]+\/[^/]/.test(path)
  const start = isDeep ? /^https?:\/\/[^/]+\// : /^https?:\/\/(?:www\.)?/
  const short = url.replace(start, '').replace(/\/$/, '')
  return short.length > LONGEST_LINK ? `${short.slice(0, 40)}...${short.slice(-15)}` : short
}

function shortTitle(title) {
  if (title.length <= LONGEST_TITLE + 3) return title
  const start = title.slice(0, LONGEST_TITLE + 1)
  const end = start.lastIndexOf(' ')
  const kept = start.slice(0, end > LONGEST_TITLE / 2 ? end : LONGEST_TITLE)
  return `${kept.replace(/[\s.,:;(-]+$/, '')}...`
}

export function textParts({ everyone, byId, tagged, icons }) {
  const external = (url, label) => {
    const address = escape(url)
    const ref = refOf(url, icons)
    const kind = ref ? ` class="site ${iconName(ref)}"` : ''
    return `<a${kind} href="${address}" title="${address}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`
  }

  const link = found => {
    const url = found.replace(TRAILING, '')
    return external(url, labelOf(url, !!refOf(url, icons))) + escape(found.slice(url.length))
  }

  const namedLink = found => {
    const [, label, url] = /^\[(.+?)\]\((.+)\)$/.exec(found)
    return external(url, label.replaceAll('`', ''))
  }

  const longNames = everyone
    .map(({ name }) => name)
    .filter(name => /\s/.test(name))
    .sort((one, two) => two.length - one.length)

  const tokens = tokensFor(longNames.map(namePattern))

  const threadLink = found => {
    const [, before, number] = /^(\D*?)#?(\d+)$/.exec(found)
    const id = Number(number)
    if (!byId.has(id)) return escape(found)
    const { title } = byId.get(id)
    const name = shortTitle(title)
    return html`${before}<a class="site to-thread" href="#thread-${id}" title="${escape(title)}">${escape(`#${id}: ${name}`)}</a>`
  }

  const token = found => {
    if (found.startsWith('`')) return `<code>${escape(found.slice(1, -1))}</code>`
    if (found.startsWith('**')) return `<b>${inline(found.slice(2, -2))}</b>`
    if (found.startsWith('~~')) return `<s>${inline(found.slice(2, -2))}</s>`
    if (found.startsWith('*')) return `<i>${inline(found.slice(1, -1))}</i>`
    if (/^\[[^\]]+\]\(https?:/i.test(found)) return namedLink(found)
    if (/^https?:/i.test(found)) return link(found)
    if (/^@everyone$/i.test(found)) return `<b class="all">${escape(found)}</b>`
    if (found.startsWith('@')) return tagged(found.slice(1), found)
    if (/^(?:threads? |#)/i.test(found)) return threadLink(found)
    return /[./]/.test(found) ? `<code>${escape(found)}</code>` : escape(found)
  }

  const inline = text =>
    text
      .split(tokens)
      .map((part, index) => (index % 2 ? token(part) : escape(part)))
      .join('')

  const drawItem = ({ number, head, rest }, index, all) => {
    const isInOrder = index === 0 || number === null || number === all[index - 1].number + 1
    const value = isInOrder ? '' : ` value="${number}"`
    return `<li${value}>${inline(head)}${draw(rest)}</li>`
  }

  const drawTable = ([head, , ...rows]) => {
    const row = (line, tag) =>
      `<tr>${cellsOf(line)
        .map(cell => `<${tag}>${inline(cell)}</${tag}>`)
        .join('')}</tr>`
    const body = rows.map(line => row(line, 'td')).join('')
    return html`<div class="grid"><table><thead>${row(head, 'th')}</thead><tbody>${body}</tbody></table></div>`
  }

  const drawLine = (line, next) => {
    const isLast = next === undefined || isBlank(next)
    return `<p${isLast ? '' : ' class="line"'}>${inline(line.trim())}</p>`
  }

  const nextBlock = lines => {
    const [line, next] = lines
    if (isBlank(line)) return ['', 1]
    if (HEADING.test(line)) return [`<h4>${inline(HEADING.exec(line)[1])}</h4>`, 1]
    if (RULE.test(line)) return ['<hr>', 1]

    if (QUOTE.test(line)) {
      const used = lengthOf(lines, one => QUOTE.test(one))
      const inside = lines.slice(0, used).map(one => one.replace(QUOTE, ''))
      return [`<blockquote>${draw(inside)}</blockquote>`, used]
    }

    if (isTable(line, next)) {
      const used = lengthOf(lines, one => one.includes('|'))
      return [drawTable(lines.slice(0, used)), used]
    }

    if (itemIn(line)) {
      const { items, used, isNumbered } = takeList(lines)
      const start = isNumbered && items[0].number !== 1 ? ` start="${items[0].number}"` : ''
      const tag = isNumbered ? 'ol' : 'ul'
      return [`<${tag}${start}>${items.map(drawItem).join('')}</${tag}>`, used]
    }

    return [drawLine(line, next), 1]
  }

  const draw = lines => {
    const drawn = []
    let rest = lines
    while (rest.length) {
      const [block, used] = nextBlock(rest)
      drawn.push(block)
      rest = rest.slice(used)
    }
    return drawn.join('')
  }

  const blocks = text => draw(text.replaceAll('\t', '    ').split('\n'))

  const codeBlock = text =>
    html`<div class="code"><b>Code:</b><pre>${escape(text.trim())}</pre></div>`

  const format = text =>
    text
      .split(/```(?:\w*\n)?([\s\S]*?)```/)
      .map((part, index) => (index % 2 ? codeBlock(part) : blocks(part)))
      .join('')

  return { inline, blocks, format }
}
