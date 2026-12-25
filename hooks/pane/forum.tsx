import type { EngineInterface } from 'claude-code'

import type { Category, Thread } from '../../types'
import { openPage } from '../board/web'
import { colorOf } from '../lib/looks'
import { wordsOf } from '../lib/search'
import { clock, counted, oneLine } from '../lib/text'
import { ORDERS, imagesOf, messagesOf, newestFirst, summaryOf } from '../lib/threads'
import {
  readIsWhole,
  readOrder,
  readQuery,
  readReadCounts,
  readSection,
  updateIsWhole,
  updateOrder,
  updateSection,
} from '../state'
import { NewThread, Usage } from './parts'
import { Avatar, Role } from './people'
import { Questions } from './questions'
import { Results, SearchBox } from './search'
import { Shoutbox } from './shoutbox'
import { showThread } from './show'
import { fullName, nameOf, voiced } from './view'
import type { PaneInput, View } from './view'

const EVERYTHING = '*'

type Place = {
  chosen: string | null
  top: string | null
  sections: string[]
  subs: Category[]
  about: string | undefined
  isWhole: boolean
  isFolder: boolean
  countIn: (name: string | null) => number
  threads: Thread[]
}

function placeOf({ threads, categories }: View, wanted: string | null, isWhole: boolean): Place {
  const parentOf = (name: string) => categories.find(one => one.name === name)?.parent
  const isIn = (thread: Thread, name: string | null) =>
    !name || thread.section === name || parentOf(thread.section) === name
  const isUsed = (name: string) => threads.some(thread => isIn(thread, name))
  const chosen = wanted && (parentOf(wanted) || isUsed(wanted)) ? wanted : null
  const subs = categories.filter(({ parent }) => chosen !== null && parent === chosen)
  const names = [
    ...categories.map(({ name }) => name),
    ...threads.map(thread => thread.section).sort(),
  ]
  return {
    chosen,
    top: chosen && (parentOf(chosen) ?? chosen),
    sections: [...new Set(names)].filter(name => !parentOf(name) && isUsed(name)),
    subs,
    about: categories.find(({ name }) => name === chosen)?.about,
    isWhole,
    isFolder: subs.length > 0 && !isWhole,
    countIn: name => threads.filter(thread => isIn(thread, name)).length,
    threads: threads.filter(thread => isIn(thread, chosen)),
  }
}

async function goTo($: EngineInterface, name: string | null, isWhole = false): Promise<void> {
  await updateIsWhole($, () => isWhole)
  await updateSection($, () => name)
}

function Header($: EngineInterface, e: PaneInput, { threads, online }: View) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const members = new Set(threads.flatMap(messagesOf).map(post => post.from)).size
  const open = () => openPage($).catch(() => void $.ui.toast("Couldn't open the page."))
  return (
    <Box gap={2}>
      <Text bold>{counted(threads.length, 'thread', 'threads')}</Text>
      <Text dimColor>{`${counted(members, 'member', 'members')}, ${online.size} online`}</Text>
      {NewThread($, e)}
      <Button key="page" onPress={open}>
        <Text color="suggestion">open as web page</Text>
      </Button>
    </Box>
  )
}

function Sections($: EngineInterface, e: PaneInput, { sections, top, countIn }: Place) {
  const { Box, Text, Button } = $.ui.resolve(e)
  return (
    <Box flexWrap="wrap" columnGap={2}>
      {[null, ...sections].map(name => (
        <Button key={`section-${name ?? EVERYTHING}`} plain onPress={() => goTo($, name)}>
          <Text bold={name === top} inverse={name === top} color={name ? colorOf(name) : undefined}>
            {` ${name ?? 'Everything'} ${countIn(name)} `}
          </Text>
        </Button>
      ))}
    </Box>
  )
}

function Path($: EngineInterface, e: PaneInput, { chosen, top, subs, isWhole }: Place) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const isInside = chosen !== top || (subs.length > 0 && isWhole)
  return (
    chosen &&
    top &&
    isInside && (
      <Box gap={1}>
        <Button key="up" plain onPress={() => goTo($, top)}>
          <Text color="suggestion">{`‹ ${top}`}</Text>
        </Button>
        <Text bold>{chosen === top ? 'All threads' : chosen}</Text>
      </Box>
    )
  )
}

function Sorting($: EngineInterface, e: PaneInput, order: string) {
  const { Box, Select } = $.ui.resolve(e)
  return (
    <Box marginBottom={1}>
      <Select
        key="order"
        label="Sort"
        value={order}
        options={Object.entries(ORDERS).map(([value, { label }]) => ({ value, label }))}
        onSelect={value => void updateOrder($, () => value)}
      />
    </Box>
  )
}

function Folders($: EngineInterface, e: PaneInput, view: View, { chosen, threads, subs }: Place) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const countOf = (name: string) => view.threads.filter(thread => thread.section === name).length
  return (
    <Box flexDirection="column" marginTop={1} overflowY="scroll">
      <Button key="folder-*" plain onPress={() => goTo($, chosen, true)}>
        <Text bold>{`▸ All threads (${threads.length})`}</Text>
      </Button>
      {subs.map(({ name, about }) => (
        <Box key={`folder-row-${name}`} flexDirection="column" marginTop={1}>
          <Button key={`folder-${name}`} plain onPress={() => goTo($, name)}>
            <Text bold color={colorOf(name)}>{`▸ ${name} (${countOf(name)})`}</Text>
          </Button>
          {about && <Text dimColor wrap="wrap">{`  ${about}`}</Text>}
        </Box>
      ))}
    </Box>
  )
}

function ThreadRow($: EngineInterface, e: PaneInput, view: View, thread: Thread, seen: number) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const unread = messagesOf(thread).length - seen
  const last = thread.replies.at(-1)
  const images = imagesOf(thread).length
  const summary = summaryOf(thread)
  const Fact = (text: string, color?: string) => (
    <Box flexShrink={0}>
      <Text color={color}>{text}</Text>
    </Box>
  )
  const DimFact = (text: string) => (
    <Box flexShrink={0}>
      <Text dimColor>{text}</Text>
    </Box>
  )
  return (
    <Box key={`thread-${thread.id}`} gap={1} marginBottom={1}>
      {Avatar($, e, view, thread.from)}
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        <Button key={`open-${thread.id}`} plain onPress={() => showThread($, thread)}>
          <Text bold={unread > 0} wrap="wrap">
            {thread.title}
          </Text>
        </Button>
        <Box gap={1}>
          {Fact(nameOf(view, thread.from), colorOf(thread.from))}
          {Role($, e, view, thread.from)}
          {DimFact(counted(thread.replies.length, 'reply', 'replies'))}
          {images > 0 && DimFact(counted(images, 'image', 'images'))}
          {summary && Fact(summary)}
          {unread > 0 && Fact(`${unread} new`, 'warning')}
          {thread.solvedBy && Fact('solved', 'success')}
        </Box>
        <Text color={colorOf(thread.section)} wrap="truncate-end">
          {`▪ ${thread.section}`}
        </Text>
        {last && (
          <Text dimColor wrap="truncate-end">
            {`${fullName(view, last.from)}, ${clock(last.at)}: ${oneLine(voiced(view, last.text))}`}
          </Text>
        )}
      </Box>
    </Box>
  )
}

async function ThreadList(
  $: EngineInterface,
  e: PaneInput,
  view: View,
  threads: Thread[],
  order: string,
) {
  const { Box, Text } = $.ui.resolve(e)
  const seen = await readReadCounts($)
  const sorted = [...threads].sort(ORDERS[order]?.sort ?? newestFirst)
  return (
    <Box flexDirection="column" overflowY="scroll">
      {sorted.length === 0 && <Text dimColor>No threads here yet.</Text>}
      {sorted.map(thread => ThreadRow($, e, view, thread, seen[thread.at] ?? 0))}
    </Box>
  )
}

export function EmptyForum($: EngineInterface, e: PaneInput, view: View) {
  const { Box, Text } = $.ui.resolve(e)
  return (
    <Box flexDirection="column" paddingX={1}>
      <Text bold>Bulletin</Text>
      {Usage($, e, view)}
      <Text dimColor>No threads yet.</Text>
      {NewThread($, e)}
    </Box>
  )
}

export async function Forum($: EngineInterface, e: PaneInput, view: View) {
  const { Box, Text } = $.ui.resolve(e)
  const place = placeOf(view, await readSection($), await readIsWhole($))
  const order = await readOrder($)
  const words = wordsOf(await readQuery($))
  const isSearching = words.length > 0
  const Content = () => {
    if (isSearching) return Results($, e, view, place.threads, words)
    if (place.isFolder) return Folders($, e, view, place)
    return ThreadList($, e, view, place.threads, order)
  }
  return (
    <Box flexDirection="column" paddingX={1}>
      {Header($, e, view)}
      {Usage($, e, view)}
      {Questions($, e, view)}
      {await Shoutbox($, e)}
      {await SearchBox($, e, view, isSearching)}
      {Sections($, e, place)}
      {Path($, e, place)}
      {place.about && (
        <Text dimColor wrap="wrap">
          {place.about}
        </Text>
      )}
      {!place.isFolder && Sorting($, e, order)}
      {await Content()}
    </Box>
  )
}
