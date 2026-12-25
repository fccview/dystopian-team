import { expect, test } from 'claude-code/testing'

import { textParts } from '../bin/page/text.mjs'

const { format } = textParts({
  everyone: [],
  byId: new Map(),
  user: (_: string, found: string) => found,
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

test('names links to code hosts, and marks the ones to GitHub', () => {
  const pull = format('https://github.com/some/tool/pull/12.')
  expect(pull).toContain('class="github"')
  expect(pull).toContain('>tool#12</a>.')
  expect(format('https://github.com/some/tool/commit/0123456789')).toContain('>tool@0123456</a>')
  expect(format('https://github.com/some/tool/')).toContain('>some/tool</a>')
  expect(format('https://codeberg.org/some/tool/issues/3')).not.toContain('class="github"')
  expect(format('https://github.com.example.net/a')).not.toContain('class="github"')
})
