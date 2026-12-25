import type { EngineInterface } from 'claude-code'

import type { Message } from '../../types'
import { FACE, avatar, colorOf } from '../lib/looks'
import { PERSON, same } from '../lib/names'
import { counted } from '../lib/text'
import { messagesOf } from '../lib/threads'
import { cardWidth, nameOf, roleOf } from './view'
import type { PaneInput, View } from './view'

export function Avatar($: EngineInterface, e: PaneInput, view: View, name: string) {
  const { Box, Text, Image } = $.ui.resolve(e)
  const { isKitty, isBackground, faces } = view
  const portrait = isKitty || isBackground ? faces[name.toLowerCase()] : undefined
  if (portrait && isKitty) {
    return (
      <Box flexShrink={0}>
        <Image source={{ file: portrait.path, format: 'png' }} {...FACE} alt={name} />
      </Box>
    )
  }
  return (
    <Box flexDirection="column" flexShrink={0}>
      {portrait
        ? portrait.rows.map((row, index) => (
            <Text key={`row-${index}`}>
              {row.map((run, place) => (
                <Text key={`run-${place}`} color={run.color} backgroundColor={run.back}>
                  {run.text}
                </Text>
              ))}
            </Text>
          ))
        : avatar(name).map((row, index) => (
            <Text key={`row-${index}`} color={colorOf(name)}>
              {row}
            </Text>
          ))}
    </Box>
  )
}

export function Role($: EngineInterface, e: PaneInput, view: View, name: string) {
  const { Text } = $.ui.resolve(e)
  const role = roleOf(view, name)
  return (
    role && (
      <Text color={colorOf(name)} dimColor wrap="truncate-end">
        {`[${role}]`}
      </Text>
    )
  )
}

export function Presence($: EngineInterface, e: PaneInput, view: View, name: string) {
  const { Text } = $.ui.resolve(e)
  if (name === PERSON) return null
  const left = view.faces[name.toLowerCase()]?.left
  if (left) return <Text color="error">{left}</Text>
  if (view.online.has(name.toLowerCase())) return <Text color="success">● online</Text>
  return <Text dimColor>○ offline</Text>
}

export function Author($: EngineInterface, e: PaneInput, view: View, post: Message) {
  const { Box, Text } = $.ui.resolve(e)
  const name = post.from
  const info = view.faces[name.toLowerCase()]?.info ?? []
  const written = view.threads.flatMap(messagesOf).filter(one => same(one.from, name))
  return (
    <Box position="relative" flexShrink={0}>
      <Text bold color={colorOf(name)}>
        {nameOf(view, name)}
      </Text>
      <Box
        position="absolute"
        top={1}
        left={0}
        width={cardWidth(e, 48)}
        display="none"
        hover={{ display: 'flex' }}
        flexDirection="column"
        paddingX={1}
        backgroundColor="userMessageBackground"
      >
        <Text bold color={colorOf(name)}>
          {nameOf(view, name)}
        </Text>
        <Text>{name === PERSON ? 'Board owner' : (roleOf(view, name) ?? 'Member')}</Text>
        {Presence($, e, view, name)}
        {info.map(([label, value]) => (
          <Text key={`info-${label}`} wrap="wrap">{`${label}: ${value}`}</Text>
        ))}
        <Text dimColor>{counted(written.length, 'post', 'posts')}</Text>
      </Box>
    </Box>
  )
}
