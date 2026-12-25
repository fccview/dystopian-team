import type { EngineInterface } from 'claude-code'

import {
  answerStart,
  answerTo,
  choiceOf,
  isOpen,
  openQuestions,
  pickedAnswer,
} from '../../scripts/questions.mjs'
import type { Message, Thread } from '../../types'
import { openComposer } from '../board/compose'
import { replyAsPerson } from '../board/posts'
import { colorOf } from '../lib/looks'
import { clock } from '../lib/text'
import { showThread } from './show'
import { fullName, voiced } from './view'
import type { PaneInput, View } from './view'

function Choices($: EngineInterface, e: PaneInput, view: View, thread: Thread, post: Message) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const pick = (index: number) =>
    void replyAsPerson($, thread.id, pickedAnswer(post, index)).catch(() =>
      $.ui.toast("Couldn't pass on your answer."),
    )
  const write = () =>
    openComposer($, {
      id: thread.id,
      title: thread.title,
      last: `${fullName(view, post.from)}: ${voiced(view, post.text)}`,
      start: answerStart(post),
    })
  return (
    <Box flexDirection="column">
      {(post.question?.options ?? []).map((option: string, index: number) => (
        <Button key={`answer-${post.key}-${index}`} plain onPress={() => pick(index)}>
          <Text color="suggestion" wrap="wrap">
            {choiceOf(option, index)}
          </Text>
        </Button>
      ))}
      <Button key={`answer-${post.key}-other`} plain onPress={write}>
        <Text color="suggestion">Other, write an answer</Text>
      </Button>
    </Box>
  )
}

export function Question(
  $: EngineInterface,
  e: PaneInput,
  view: View,
  thread: Thread,
  post: Message,
) {
  const { Box, Text } = $.ui.resolve(e)
  if (!post.question) return null
  const { blocks, options } = post.question
  const place = answerTo(thread, post)
  const state = post.withdrawn ? 'Taken back, no answer needed' : `Answered in post ${place}`
  return (
    <Box flexDirection="column">
      <Text color="warning" wrap="wrap">{`Blocked until answered: ${voiced(view, blocks)}`}</Text>
      {isOpen(thread, post) ? (
        Choices($, e, view, thread, post)
      ) : (
        <Text dimColor wrap="wrap">
          {[...options.map(choiceOf), state].join('\n')}
        </Text>
      )}
    </Box>
  )
}

export function Questions($: EngineInterface, e: PaneInput, view: View) {
  const { Box, Text, Button, Markdown } = $.ui.resolve(e)
  const open = openQuestions(view.threads)
  return (
    open.length > 0 && (
      <Box flexDirection="column" borderStyle="round" borderColor="error" paddingX={1}>
        <Text bold color="error">{`Questions for you (${open.length})`}</Text>
        {open.map(({ thread, post, place }) => (
          <Box key={`question-${post.key}`} flexDirection="column" marginTop={1}>
            <Box gap={1}>
              <Text bold color={colorOf(post.from)}>
                {fullName(view, post.from)}
              </Text>
              <Text dimColor>{clock(post.at)}</Text>
              <Button
                key={`question-open-${post.key}`}
                plain
                onPress={() => showThread($, thread, place - 1)}
              >
                <Text color="suggestion" wrap="truncate-end">{`in ${thread.title}`}</Text>
              </Button>
            </Box>
            <Markdown text={voiced(view, post.text)} />
            {Question($, e, view, thread, post)}
          </Box>
        ))}
      </Box>
    )
  )
}
