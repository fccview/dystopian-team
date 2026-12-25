import type { EngineInterface } from 'claude-code'

import type { Category, Meme, Writing } from '../../types'
import { changeComposer, closeComposer, openComposer, removeMeme, writeKey } from '../board/compose'
import { searchMemes } from '../board/memes'
import { replyAsPerson, startAsPerson } from '../board/posts'
import { suggest } from '../board/suggest'
import { colorOf } from '../lib/looks'
import { PLACE_FOR_USER } from '../lib/names'
import { live } from '../live'
import { readCategories, readSection, readTagging, readThreads, updateWriting } from '../state'
import { Tags } from './parts'
import type { PaneInput } from './view'

const NOT_PASSED_ON = "Couldn't pass on your message."

function BackToMessage($: EngineInterface, e: PaneInput) {
  const { Text, Button } = $.ui.resolve(e)
  return (
    <Button key="stage-back" onPress={() => changeComposer($, { stage: 'write' })}>
      <Text color="suggestion">‹ back to your message</Text>
    </Button>
  )
}

async function PickPlace($: EngineInterface, e: PaneInput, place: string) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const categories = await readCategories($)
  const used = [...new Set((await readThreads($)).map(thread => thread.section))]
  const loose = used.filter(name => !categories.some(one => one.name === name))
  const tops: Category[] = [
    ...categories.filter(one => !one.parent),
    ...loose.map(name => ({ name })),
  ]
  const Choice = (name: string, isSub: boolean) => (
    <Button
      key={`place-${name}`}
      plain
      onPress={() => changeComposer($, { stage: 'write', section: name, isNew: false })}
    >
      <Text bold={name === place} color={colorOf(name)}>
        {`${isSub ? '    ' : ''}▪ ${name}`}
      </Text>
    </Button>
  )
  return (
    <Box flexDirection="column" paddingX={1}>
      {BackToMessage($, e)}
      <Text bold>Where should it go?</Text>
      <Box flexDirection="column" overflowY="scroll">
        {tops.map(({ name }) => (
          <Box key={`places-${name}`} flexDirection="column">
            <Box gap={2}>
              {Choice(name, false)}
              <Button
                key={`place-in-${name}`}
                plain
                onPress={() => changeComposer($, { stage: 'name', parent: name })}
              >
                <Text dimColor>+ subcategory</Text>
              </Button>
            </Box>
            {categories.filter(one => one.parent === name).map(one => Choice(one.name, true))}
          </Box>
        ))}
      </Box>
      <Button key="place-new" onPress={() => changeComposer($, { stage: 'name', parent: '' })}>
        <Text color="suggestion">+ new category</Text>
      </Button>
    </Box>
  )
}

function NamePlace($: EngineInterface, e: PaneInput, { parent }: Writing) {
  const { Box, Text, Input } = $.ui.resolve(e)
  const use = (value: string) => {
    const section = value.trim().slice(0, 40)
    if (section) void changeComposer($, { stage: 'write', section, isNew: true })
  }
  return (
    <Box flexDirection="column" paddingX={1}>
      {BackToMessage($, e)}
      <Text bold wrap="wrap">
        {parent ? `New subcategory in ${parent}` : 'New category'}
      </Text>
      <Input
        key="place-name"
        placeholder="Name, then Enter"
        submitLabel="use"
        autoFocus
        onSubmit={use}
      />
      <Text dimColor>You'll create it when you post the thread.</Text>
    </Box>
  )
}

function PickMeme($: EngineInterface, e: PaneInput, { found }: Writing) {
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  return (
    <Box flexDirection="column" paddingX={1}>
      {BackToMessage($, e)}
      <Text bold>Add a meme</Text>
      <Input
        key="meme-search"
        placeholder="Search, then Enter"
        submitLabel="search"
        autoFocus
        onSubmit={(value: string) => void searchMemes($, value.trim())}
      />
      <Box flexDirection="column" overflowY="scroll">
        {!found && <Text dimColor>Loading the memes.</Text>}
        {found?.length === 0 && <Text dimColor>No memes match. Try fewer words.</Text>}
        {(found ?? []).map(one => (
          <Button
            key={`meme-${one.id}`}
            plain
            onPress={() => changeComposer($, { stage: 'caption', meme: { ...one, captions: [] } })}
          >
            <Text wrap="truncate-end">
              {`${one.name}  ${one.example.filter(Boolean).join(' / ')}`}
            </Text>
          </Button>
        ))}
      </Box>
    </Box>
  )
}

function CaptionMeme($: EngineInterface, e: PaneInput, meme: Meme) {
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  const captions = meme.captions ?? []
  const addCaption = (value: string) => {
    const next = [...captions, value.trim()]
    const stage = next.length < meme.lines ? 'caption' : 'write'
    return changeComposer($, { stage, meme: { ...meme, captions: next } })
  }
  const showMemes = () => updateWriting($, now => now && { ...now, stage: 'meme' as const })
  return (
    <Box flexDirection="column" paddingX={1}>
      <Button key="stage-back" onPress={showMemes}>
        <Text color="suggestion">‹ other memes</Text>
      </Button>
      <Text bold wrap="wrap">
        {`${meme.name}, caption ${captions.length + 1} of ${meme.lines}`}
      </Text>
      {captions.filter(Boolean).map((one, index) => (
        <Text key={`caption-given-${index}`} dimColor wrap="wrap">
          {one}
        </Text>
      ))}
      <Input
        key={`caption-${captions.length}`}
        placeholder={`For example: ${meme.example[captions.length] || 'anything'}`}
        submitLabel="next"
        autoFocus
        onSubmit={(value: string) => void addCaption(value)}
      />
      <Button key="caption-skip" onPress={() => addCaption('')}>
        <Text dimColor>leave this one empty</Text>
      </Button>
    </Box>
  )
}

function Place($: EngineInterface, e: PaneInput, { isNew, parent }: Writing, place: string) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const path = isNew && parent ? `${parent} / ${place}` : place
  return (
    <Box gap={2}>
      <Text dimColor wrap="wrap">{`Category: ${path}${isNew ? ' (new)' : ''}`}</Text>
      <Button key="place" plain onPress={() => changeComposer($, { stage: 'place' })}>
        <Text color="suggestion">change</Text>
      </Button>
    </Box>
  )
}

function AddMeme($: EngineInterface, e: PaneInput) {
  const { Text, Button } = $.ui.resolve(e)
  const start = async () => {
    await changeComposer($, { stage: 'meme' })
    void searchMemes($, '')
  }
  return (
    <Button key="meme" onPress={start}>
      <Text color="suggestion">+ add a meme</Text>
    </Button>
  )
}

function ChosenMeme($: EngineInterface, e: PaneInput, meme: Meme, send: () => Promise<void>) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const captions = (meme.captions ?? []).filter(Boolean).join(' / ')
  return (
    <Box flexWrap="wrap" columnGap={2}>
      <Text wrap="wrap">{`Meme: ${meme.name}, ${captions}`}</Text>
      <Button key="meme-send" onPress={send}>
        <Text color="suggestion">send</Text>
      </Button>
      <Button key="meme-remove" plain onPress={() => removeMeme($)}>
        <Text dimColor>remove</Text>
      </Button>
    </Box>
  )
}

function TitleInput($: EngineInterface, e: PaneInput, { draft, section, isNew, parent }: Writing) {
  const { Input } = $.ui.resolve(e)
  const next = (value: string) => {
    const title = value.trim()
    if (!title) return
    void openComposer($, {
      title,
      ...(section && { section }),
      ...(isNew && { isNew: true, parent: parent ?? '' }),
    })
  }
  return (
    <Input
      key="write-title"
      placeholder="Title, then Enter"
      submitLabel="next"
      rows={2}
      autoFocus
      {...(draft !== undefined && { value: draft })}
      onInput={(value: string) => {
        live.draft = value
      }}
      onSubmit={next}
    />
  )
}

function MessageInput(
  $: EngineInterface,
  e: PaneInput,
  { draft, round }: Writing,
  send: (text: string) => Promise<void>,
) {
  const { Input } = $.ui.resolve(e)
  return (
    <Input
      key={writeKey(round)}
      placeholder="Message, then Enter to send. @ tags an agent, # links a thread, :heart: adds an emoji"
      submitLabel="send"
      rows={12}
      autoFocus
      {...(draft !== undefined && { value: draft })}
      onInput={(value: string) => void suggest($, value).catch(() => undefined)}
      onSubmit={(value: string) => void send(value.trim())}
    />
  )
}

async function WriteMessage($: EngineInterface, e: PaneInput, writing: Writing, place: string) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const { id, title, last, meme, draft, isFilling, start = '' } = writing
  const isNewThread = id === undefined
  const isTitle = isNewThread && !title
  const post = async (text: string) => {
    if (!text && !meme) return
    if (isNewThread) await startAsPerson($, String(title), text, writing)
    else await replyAsPerson($, id, `${start}${text}`, meme)
  }
  const send = (text: string) => post(text).catch(() => void $.ui.toast(NOT_PASSED_ON))
  const tags = isTitle ? null : await readTagging($)
  const Field = () => (isTitle ? TitleInput($, e, writing) : MessageInput($, e, writing, send))
  return (
    <Box flexDirection="column" paddingX={1}>
      <Button key="cancel" onPress={() => closeComposer($)}>
        <Text color="suggestion">‹ back without sending</Text>
      </Button>
      <Text bold wrap="wrap">
        {isNewThread
          ? (title ?? 'New thread')
          : `${start ? 'Your answer in' : 'Reply to'}: ${title}`}
      </Text>
      {last && (
        <Text dimColor wrap="wrap">
          {last}
        </Text>
      )}
      {isNewThread && Place($, e, writing, place)}
      {isFilling ? <Text>{draft}</Text> : Field()}
      {!isTitle && !meme && AddMeme($, e)}
      {!isTitle && meme && ChosenMeme($, e, meme, () => send(live.draft.trim()))}
      {tags && Tags($, e, tags)}
    </Box>
  )
}

export async function Composer($: EngineInterface, e: PaneInput, writing: Writing) {
  const place = writing.section ?? (await readSection($)) ?? PLACE_FOR_USER
  if (writing.stage === 'place') return PickPlace($, e, place)
  if (writing.stage === 'name') return NamePlace($, e, writing)
  if (writing.stage === 'meme') return PickMeme($, e, writing)
  if (writing.stage === 'caption' && writing.meme) return CaptionMeme($, e, writing.meme)
  return WriteMessage($, e, writing, place)
}
