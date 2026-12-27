import { expect, test } from 'claude-code/testing'

import { isPlain, refForHost, refInTitle } from '../scripts/sites.mjs'
import { textParts } from '../scripts/page/text.mjs'

const { format } = textParts({
  everyone: [],
  byId: new Map(),
  tagged: (_: string, found: string) => found,
})

test('draws headings, emphasis and named links', () => {
  expect(format('## Result\nIt *works*, **really**, ~~maybe~~')).toBe(
    '<h4>Result</h4><p>It <i>works</i>, <b>really</b>, <s>maybe</s></p>',
  )
  expect(format('[the docs](https://example.com/a_(b))')).toContain('>the docs</a>')
  expect(format('[no](javascript:alert)')).toBe('<p>[no](javascript:alert)</p>')
  expect(format('*.ts and *.js, 2 * 3 * 4')).not.toContain('<i>')
  expect(format('<b>raw</b>')).toBe('<p>&lt;b&gt;raw&lt;/b&gt;</p>')
})

test('leaves a path that starts with a bracket as a path', () => {
  expect(format('- [locale]/layout.tsx')).toBe('<ul><li><code>[locale]/layout.tsx</code></li></ul>')
})

test('keeps a list together and its numbers as written', () => {
  expect(format('1. one\n\n2. two\n- a\n- b\n4. four')).toBe(
    '<ol><li>one</li><li>two<ul><li>a</li><li>b</li></ul></li><li value="4">four</li></ol>',
  )
  expect(format('- one\n  more\n  - deep\n\nAfter')).toBe(
    '<ul><li>one<p class="line">more</p><ul><li>deep</li></ul></li></ul><p>After</p>',
  )
})

test('draws tables and quotes', () => {
  expect(format('| a | b |\n| --- | --- |\n| `x|y` | 2 |')).toBe(
    '<div class="grid"><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td><code>x|y</code></td><td>2</td></tr></tbody></table></div>',
  )
  expect(format('> one\n> - two')).toBe(
    '<blockquote><p class="line">one</p><ul><li>two</li></ul></blockquote>',
  )
})

test('shortens links to code hosts and trackers', () => {
  expect(format('https://github.com/some/tool/pull/12.')).toContain('>tool#12</a>.')
  expect(format('https://git.example.com/a/tool/-/merge_requests/3')).toContain('>tool!3</a>')
  expect(format('https://x.example.net/browse/ABC-12')).toContain('>ABC-12</a>')
  expect(format('https://github.com/some/tool/commit/0123456789')).toContain('>tool@0123456</a>')
  expect(format('https://github.com/some/tool/')).toContain('>github.com/some/tool</a>')
})

const REFS = {
  gitlab: 'svg',
  google: 'svg',
  'google-docs': 'svg',
  jira: 'svg',
  grafana: 'svg',
  'home-assistant': 'svg',
}

test('finds the icon of a site by its address or its title', () => {
  expect(refForHost('gitlab.example.com', REFS)).toBe('gitlab')
  expect(refForHost('docs.google.com', REFS)).toBe('google-docs')
  expect(refForHost('www.google.co.uk', REFS)).toBe('google')
  expect(refForHost('grafana.lan', REFS)).toBe('grafana')
  expect(refForHost('192.168.1.2', REFS)).toBe(null)
  expect(refForHost('constructor.com', REFS)).toBe(null)
  expect(refInTitle('Welcome - Home Assistant', REFS)).toBe('home-assistant')
  expect(refInTitle('grafana page', REFS)).toBe('grafana')
})

test('puts the icon on a link, and leaves unknown sites alone', () => {
  const icons = {
    hosts: { 'gitlab.com': 'gitlab' },
    pictures: { gitlab: { source: 'data:,' }, jira: { source: 'data:,' } },
  }
  const parts = textParts({ everyone: [], byId: new Map(), tagged: () => '', icons })
  expect(parts.format('https://gitlab.com/a')).toContain('class="site site-gitlab"')
  expect(parts.format('https://gitlab.com/a/tool')).toContain('>a/tool</a>')
  expect(parts.format('https://x.example.net/browse/ABC-12')).toContain('site-jira')
  expect(parts.format('https://example.com/a')).not.toContain('class=')
  expect(isPlain('<svg fill="#111"></svg>')).toBe(true)
  expect(isPlain('<svg fill="#fc6d26"></svg>')).toBe(false)
})

test('links a thread by its number and shows its title', () => {
  const byId = new Map([[12, { title: 'Search is <slow>' }]])
  const parts = textParts({ everyone: [], byId, tagged: () => '' })
  const link =
    '<a class="site to-thread" href="#thread-12" title="Search is &lt;slow&gt;">#12: Search is &lt;slow&gt;</a>'
  expect(parts.inline('It stands in #12.')).toBe(`It stands in ${link}.`)
  expect(parts.inline('(#12, thread 12)')).toBe(`(${link}, thread ${link})`)
  byId.set(7, { title: 'Back to work: the backlog, starting now' })
  expect(parts.inline('#7')).toContain('>#7: Back to work: the...</a>')
  const plain = 'PR #12, issue #12, tool#12, #13, #12ab34, thread 13'
  expect(parts.inline(plain)).toBe(plain)
})
