import { expect, test } from 'claude-code/testing'

import { forumOf } from '../scripts/page/forum.mjs'
import { relationsIn } from '../scripts/page/relations.mjs'

const thread = {
  id: 1,
  section: 'notes',
  at: '2026-12-22T14:00:00Z',
  from: 'Ann',
  title: 'Slow search',
  text: '@Bo and @bo look, `@Cleo` is only code. @Anna is somebody else',
  reactions: { '👍': ['Bo'], '👎': ['Cleo'] },
  replies: [
    { at: '2026-12-22T14:01:00Z', from: 'Bo', text: '@Ann done', reactions: { '🔥': ['Bo'] } },
    { at: '2026-12-22T14:02:00Z', from: 'Cleo', text: 'me@ann.example is no tag' },
  ],
}

test('finds who tags, reacts to, disagrees with and favours whom', () => {
  const lines = [{ section: 'coworker', about: 'Ann', text: 'Kind' }]
  const minds = { bo: { sessions: [{ lines }], skills: [] } }
  const forum = forumOf({ threads: [thread], roles: {}, minds })
  const crews = [{ boss: { name: 'Ann' }, crew: [{ name: 'Bo' }] }]
  const found = relationsIn(forum, crews).map(
    ({ kind, from, to, count }) => `${from} ${kind} ${to} ${count}`,
  )
  expect(found.sort()).toEqual([
    'ann tag bo 1',
    'bo boss ann 1',
    'bo fav ann 1',
    'bo react ann 1',
    'bo tag ann 1',
    'cleo against ann 1',
  ])
})
