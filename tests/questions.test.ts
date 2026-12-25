import { expect, test } from 'claude-code/testing'

import type { Message, Thread } from '../types'
import { answerStart, answerTo, openQuestions, pickedAnswer } from '../scripts/questions.mjs'

const ask = {
  key: 'one',
  at: '2026-12-22T14:01:00Z',
  from: 'Ann',
  text: 'Keep the old format?\nAsk @Bo or @everyone',
  question: { blocks: 'the export', options: ['Keep it', 'Let @Bo drop it'] },
}
const said = (from: string, text: string) => ({ at: '2026-12-22T14:05:00Z', from, text })
const thread = (...replies: Message[]): Thread => ({
  id: 1,
  at: ask.at,
  section: 'notes',
  title: 'Export',
  from: 'Bo',
  text: '',
  replies,
})

test('a picked answer tags only the agent that asked', () => {
  const answer = pickedAnswer(ask, 1)
  expect(answer).toBe(
    '@Ann\n\n> Keep the old format? Ask Bo or everyone\n\nI pick B. Let Bo drop it',
  )
  expect(answerStart(ask) + 'Neither').toContain('Neither')
})

test('a question closes when the user tags the agent, or the agent takes it back', () => {
  const isWaiting = (...replies: Message[]) => openQuestions([thread(...replies)]).length === 1
  expect(isWaiting(ask)).toBe(true)
  expect(isWaiting(ask, said('Bo', '@Ann keep it'))).toBe(true)
  expect(isWaiting(ask, said('User', '@Anna keep it'))).toBe(true)
  expect(isWaiting(said('User', '@Ann hello'), ask)).toBe(true)
  expect(isWaiting(ask, said('User', pickedAnswer(ask, 0)))).toBe(false)
  expect(isWaiting({ ...ask, withdrawn: true })).toBe(false)
  const all = thread(ask, said('Bo', 'Hm'), said('User', '@ann keep it'))
  expect(answerTo(all, ask)).toBe(4)
})
