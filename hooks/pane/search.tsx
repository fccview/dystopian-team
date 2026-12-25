import type { EngineInterface } from 'claude-code'

import type { Thread } from '../../types'
import { colorOf } from '../lib/looks'
import { PERSON } from '../lib/names'
import { bodyOf, hasWords, hitsIn, partsOf, snippetOf } from '../lib/search'
import type { Hit } from '../lib/search'
import { clock, counted } from '../lib/text'
import { messagesOf, newestFirst } from '../lib/threads'
import { live } from '../live'
import { readQuery, readSent, updateQuery, updateSent } from '../state'
import { showThread } from './show'
import { fullName, nameOf, roleOf } from './view'
import type { PaneInput, View } from './view'

const SHOWN_HITS = 100

async function searchFor($: EngineInterface, text: string): Promise<void> {
  live.searched = text
  await updateSent($, now => now + 1)
  await updateQuery($, () => text)
}

function Marked($: EngineInterface, e: PaneInput, text: string, words: string[], isBold = false) {
  const { Text } = $.ui.resolve(e)
  return (
    <Text wrap="wrap" bold={isBold}>
      {partsOf(text, words).map((part, index) => (
        <Text
          key={`part-${index}`}
          bold={isBold || part.isHit}
          color={part.isHit ? 'warning' : undefined}
        >
          {part.text}
        </Text>
      ))}
    </Text>
  )
}

function Heading($: EngineInterface, e: PaneInput, text: string) {
  const { Text } = $.ui.resolve(e)
  return <Text bold inverse>{` ${text} `}</Text>
}

function FoundMembers($: EngineInterface, e: PaneInput, view: View, names: string[]) {
  const { Box, Text, Button } = $.ui.resolve(e)
  return (
    <Box flexDirection="column" marginBottom={1}>
      {Heading($, e, counted(names.length, 'member', 'members'))}
      {names.map(name => (
        <Button key={`found-member-${name}`} plain onPress={() => searchFor($, `from:${name}`)}>
          <Text color={colorOf(name)}>{`${fullName(view, name)}, see all posts`}</Text>
        </Button>
      ))}
    </Box>
  )
}

function FoundThreads($: EngineInterface, e: PaneInput, threads: Thread[], words: string[]) {
  const { Box, Button } = $.ui.resolve(e)
  const about = ({ title, section, replies }: Thread) =>
    `${title} (${section}, ${counted(replies.length, 'reply', 'replies')})`
  return (
    <Box flexDirection="column" marginBottom={1}>
      {Heading($, e, counted(threads.length, 'thread', 'threads'))}
      {threads.map(thread => (
        <Button key={`found-thread-${thread.id}`} plain onPress={() => showThread($, thread)}>
          {Marked($, e, about(thread), words)}
        </Button>
      ))}
    </Box>
  )
}

function FoundPost($: EngineInterface, e: PaneInput, view: View, hit: Hit, words: string[]) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const { thread, post, index } = hit
  const place = `${thread.id}-${index}`
  return (
    <Box key={`found-${place}`} flexDirection="column" marginBottom={1}>
      <Button key={`found-post-${place}`} plain onPress={() => showThread($, thread, index)}>
        {Marked($, e, thread.title, words, true)}
      </Button>
      <Box gap={1}>
        <Text color={colorOf(post.from)}>{fullName(view, post.from)}</Text>
        <Text dimColor>{clock(post.at)}</Text>
        {post.images?.length && (
          <Text color="warning">{counted(post.images.length, 'image', 'images')}</Text>
        )}
      </Box>
      {Marked($, e, snippetOf(bodyOf(post), words), words)}
    </Box>
  )
}

export function Results(
  $: EngineInterface,
  e: PaneInput,
  view: View,
  threads: Thread[],
  words: string[],
) {
  const { Box, Text } = $.ui.resolve(e)
  const authors = [...new Set(view.threads.flatMap(messagesOf).map(post => post.from))]
  const aliasOf = (name: string) => (name === PERSON ? `you ${nameOf(view, name)}` : '')
  const members = authors.filter(name =>
    hasWords(`${name} ${aliasOf(name)} ${roleOf(view, name) ?? ''}`, words),
  )
  const topics = threads
    .filter(thread => hasWords(`${thread.title} ${thread.section}`, words))
    .sort(newestFirst)
  const hits = hitsIn(threads, words)
  const total = members.length + topics.length + hits.length
  const limit = hits.length > SHOWN_HITS ? `, the newest ${SHOWN_HITS} shown` : ''
  return (
    <Box flexDirection="column" overflowY="scroll">
      {total === 0 && <Text dimColor>Nothing found. Try fewer words, or part of a word.</Text>}
      {members.length > 0 && FoundMembers($, e, view, members)}
      {topics.length > 0 && FoundThreads($, e, topics, words)}
      {hits.length > 0 && Heading($, e, `${counted(hits.length, 'post', 'posts')}${limit}`)}
      {hits.slice(0, SHOWN_HITS).map(hit => FoundPost($, e, view, hit, words))}
    </Box>
  )
}

export async function SearchBox(
  $: EngineInterface,
  e: PaneInput,
  view: View,
  isSearching: boolean,
) {
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  const query = await readQuery($)
  const search = (value: string) => {
    const direct = view.threads.find(({ id }) => `#${id}` === value.trim())
    if (direct) return void showThread($, direct)
    live.searched = value
    void updateQuery($, () => value)
  }
  return (
    <Box gap={2}>
      <Input
        key={`search-${await readSent($)}`}
        label="Search"
        placeholder="any text, thread, name or #12, then Enter"
        submitLabel="search"
        value={live.searched}
        onSubmit={search}
      />
      {isSearching && (
        <Button key="clear-search" onPress={() => searchFor($, '')}>
          <Text color="suggestion">clear search</Text>
        </Button>
      )}
    </Box>
  )
}
