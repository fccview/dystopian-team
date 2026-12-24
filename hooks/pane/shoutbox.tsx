import type { EngineInterface } from 'claude-code'

import { resetShout, shoutKey } from '../board/compose'
import { shoutAsPerson } from '../board/posts'
import { suggest } from '../board/suggest'
import { clock } from '../lib/text'
import { live } from '../live'
import { readIsShoutOpen, readShouting, readShouts, readTagging, updateIsShoutOpen } from '../state'
import { Tags } from './parts'
import type { PaneInput } from './view'

const SHOWN = 3

async function ShoutInput($: EngineInterface, e: PaneInput, count: number) {
  const { Text, Input } = $.ui.resolve(e)
  const shouting = await readShouting($)
  if (shouting?.isFilling) return <Text>{shouting.draft}</Text>
  const shout = async (value: string) => {
    const text = value.trim()
    if (!text) return
    live.draft = ''
    await resetShout($, '')
    live.outbox.push(() => shoutAsPerson($, text))
  }
  return (
    <Input
      key={shoutKey(count, shouting?.round)}
      label="Shout"
      placeholder="to every agent, then Enter"
      submitLabel="shout"
      {...(shouting && { value: shouting.draft })}
      onInput={(value: string) => void suggest($, value).catch(() => undefined)}
      onSubmit={shout}
    />
  )
}

export async function Shoutbox($: EngineInterface, e: PaneInput) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const shouts = await readShouts($)
  const isOpen = await readIsShoutOpen($)
  const tags = await readTagging($)
  const latest = shouts.at(-1)
  const count = shouts.length > 0 ? ` (${shouts.length})` : ''
  const preview = !isOpen && latest ? `  ${latest.text}` : ''
  const toggle = async () => {
    if (isOpen) await resetShout($, live.draft)
    await updateIsShoutOpen($, () => !isOpen)
  }
  return (
    <Box flexDirection="column" borderStyle="round" borderColor="warning" paddingX={1}>
      <Button key="shout-toggle" plain onPress={toggle}>
        <Text bold color="warning" wrap="truncate-end">
          {`${isOpen ? '▾' : '▸'} Shoutbox${count}${preview}`}
        </Text>
      </Button>
      {isOpen && shouts.length === 0 && (
        <Text dimColor>Nothing yet. What you write here goes to every agent.</Text>
      )}
      {isOpen &&
        shouts.slice(-SHOWN).map((one, index) => (
          <Text key={`shout-${index}`} wrap="wrap">
            <Text dimColor>{`${clock(one.at)} `}</Text>
            {one.text}
          </Text>
        ))}
      {isOpen && (await ShoutInput($, e, shouts.length))}
      {isOpen && tags && Tags($, e, tags)}
    </Box>
  )
}
