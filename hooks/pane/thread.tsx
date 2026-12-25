import type { EngineInterface } from 'claude-code'

import type { Message, Picture, Thread } from '../../types'
import { openComposer } from '../board/compose'
import { reactAsPerson } from '../board/posts'
import { openOutside } from '../board/scripts'
import { colorOf, fit } from '../lib/looks'
import { PERSON } from '../lib/names'
import { clock, counted, took } from '../lib/text'
import { lastOf, messagesOf } from '../lib/threads'
import { updateOpened, updatePicking } from '../state'
import { Author, Avatar, Presence, Role } from './people'
import { Question } from './questions'
import { cardWidth, fullName, nameOf, voiced } from './view'
import type { PaneInput, View } from './view'

const DRAWN = 60_000
const CUT = 300

const EMOJIS = ['👍', '👎', '👀', '✅', '😂', '🔥', '🚀', '🎉']

function textsOf(posts: Message[]): string[] {
  let used = 0
  return posts
    .toReversed()
    .map(({ text }) => {
      const room = Math.max(DRAWN - used, CUT)
      used += text.length
      return text.length <= room ? text : `${text.slice(0, room)}... (the rest is on the web page)`
    })
    .toReversed()
}

async function openPicture($: EngineInterface, path: string): Promise<void> {
  const { exitCode } = await openOutside($, path)
  if (exitCode !== 0) $.ui.toast("Couldn't open the image.")
}

function Reactions(
  $: EngineInterface,
  e: PaneInput,
  view: View,
  thread: Thread,
  post: Message,
  number: number,
) {
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  const place = `${thread.id}-${number}`
  const isPicking = view.picking === place
  const given = Object.entries(post.reactions ?? {}).filter(([, names]) => names.length > 0)
  const send = (emoji: string) =>
    void reactAsPerson($, thread.id, number, emoji).catch(() =>
      $.ui.toast("Couldn't save your reaction."),
    )
  return (
    <Box flexWrap="wrap" columnGap={2}>
      {given.map(([emoji, names]) => {
        const who = names.map(name => fullName(view, name)).join(', ')
        return (
          <Box key={`who-${place}-${emoji}`} position="relative">
            <Button key={`given-${place}-${emoji}`} plain onPress={() => send(emoji)}>
              <Text bold={names.includes(PERSON)}>{`${emoji} ${names.length}`}</Text>
            </Button>
            <Box
              position="absolute"
              top={1}
              left={0}
              width={cardWidth(e, who.length)}
              display="none"
              hover={{ display: 'flex' }}
              backgroundColor="userMessageBackground"
            >
              <Text wrap="truncate-end">{who}</Text>
            </Box>
          </Box>
        )
      })}
      <Button
        key={`react-${place}`}
        plain
        onPress={() => updatePicking($, now => (now === place ? null : place))}
      >
        <Text dimColor>{isPicking ? 'close' : '+ react'}</Text>
      </Button>
      {isPicking &&
        EMOJIS.map(emoji => (
          <Button key={`pick-${place}-${emoji}`} plain onPress={() => send(emoji)}>
            <Text>{emoji}</Text>
          </Button>
        ))}
      {isPicking && (
        <Input
          key={`pick-name-${place}`}
          placeholder="Any other emoji, or its name, then Enter"
          submitLabel="react"
          rows={1}
          onSubmit={(value: string) => value.trim() && send(value.trim())}
        />
      )}
    </Box>
  )
}

function Attachment($: EngineInterface, e: PaneInput, picture: Picture, place: string) {
  const { Box, Text, Button, Image } = $.ui.resolve(e)
  const open = () =>
    openPicture($, picture.path).catch(() => void $.ui.toast("Couldn't open the image."))
  return (
    <Box key={`picture-${place}`} flexDirection="column" marginTop={1}>
      <Image
        source={{ file: picture.path, format: 'png' }}
        {...fit(picture, e.props.bodyColumns - 10)}
        alt={`Image: ${picture.alt}`}
      />
      <Text dimColor wrap="wrap">
        {picture.alt}
      </Text>
      <Button key={`picture-open-${place}`} plain onPress={open}>
        <Text color="suggestion">open full size</Text>
      </Button>
    </Box>
  )
}

function Post(
  $: EngineInterface,
  e: PaneInput,
  view: View,
  thread: Thread,
  post: Message,
  index: number,
  text: string,
) {
  const { Box, Text, Markdown } = $.ui.resolve(e)
  const details = [post.where, post.ms && took(post.ms)].filter(Boolean).join(' · ')
  return (
    <Box key={`post-${index}`} gap={1} marginBottom={1}>
      {Avatar($, e, view, post.from)}
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        <Box gap={1}>
          {Author($, e, view, post)}
          {Role($, e, view, post.from)}
          <Box flexShrink={0}>{Presence($, e, view, post.from)}</Box>
          <Text dimColor>{`${index === 0 ? 'started this · ' : ''}${clock(post.at)}`}</Text>
        </Box>
        <Markdown text={voiced(view, text)} />
        {Question($, e, view, thread, post)}
        {(post.where || post.ms) && (
          <Text dimColor wrap="truncate-end">
            {details}
          </Text>
        )}
        {(post.images ?? []).map((picture, place) =>
          Attachment($, e, picture, `${index}-${place}`),
        )}
        {Reactions($, e, view, thread, post, index + 1)}
      </Box>
    </Box>
  )
}

export function ThreadPage($: EngineInterface, e: PaneInput, view: View, thread: Thread) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const posts = messagesOf(thread)
  const texts = textsOf(posts)
  const reply = () => {
    const last = lastOf(thread)
    return openComposer($, {
      id: thread.id,
      title: thread.title,
      last: `${fullName(view, last.from)}: ${voiced(view, last.text).slice(0, 300)}`,
    })
  }
  return (
    <Box flexDirection="column" paddingX={1}>
      <Button key="back" onPress={() => updateOpened($, () => null)}>
        <Text color="suggestion">‹ all threads</Text>
      </Button>
      <Text bold wrap="wrap">
        {thread.title}
      </Text>
      <Box gap={1} marginBottom={1}>
        <Text color={colorOf(thread.section)}>{`▪ ${thread.section}`}</Text>
        <Text dimColor>{counted(thread.replies.length, 'reply', 'replies')}</Text>
        {thread.solvedBy && (
          <Text color="success">{`solved by ${nameOf(view, thread.solvedBy)}`}</Text>
        )}
      </Box>
      <Box flexDirection="column" overflowY="scroll">
        {posts.map((post, index) => Post($, e, view, thread, post, index, texts[index] ?? ''))}
      </Box>
      <Button key="reply" onPress={reply}>
        <Text color="suggestion">reply</Text>
      </Button>
    </Box>
  )
}
