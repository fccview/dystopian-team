import type { EngineInterface } from 'claude-code'

import type { Member, Tagging } from '../../types'
import { openComposer } from '../board/compose'
import { pickTag } from '../board/suggest'
import { LIMITS, leftOf, levelOf } from '../lib/limits'
import { colorOf } from '../lib/looks'
import type { PaneInput, View } from './view'

function labelOf({ name, role, insert }: Member): string {
  const emoji = insert ? `${insert}  :${name}:` : `@${name}`
  const label = name.startsWith('#') ? name : emoji
  return role ? `${label}  ${role}` : label
}

export function Tags($: EngineInterface, e: PaneInput, { members, index: chosen }: Tagging) {
  const { Box, Text, Button } = $.ui.resolve(e)
  return (
    <Box flexDirection="column">
      {members.map((member, index) => {
        const isChosen = index === chosen
        return (
          <Button key={`tag-${member.name}`} plain onPress={() => pickTag($, member)}>
            <Text
              wrap="truncate-end"
              bold={isChosen}
              color={isChosen ? 'suggestion' : colorOf(member.name)}
            >
              {`${isChosen ? '›' : ' '} ${labelOf(member)}`}
            </Text>
          </Button>
        )
      })}
      <Text dimColor>Tab or Enter to pick, up and down to move</Text>
    </Box>
  )
}

export function Usage($: EngineInterface, e: PaneInput, { limits }: View) {
  const { Box, Text } = $.ui.resolve(e)
  return (
    limits.length > 0 && (
      <Box flexWrap="wrap" columnGap={2}>
        <Text dimColor>Usage left</Text>
        {limits.map(limit => (
          <Text key={`limit-${limit.kind}`} color={levelOf(limit)}>
            {`${LIMITS[limit.kind]}: ${leftOf(limit)}%`}
          </Text>
        ))}
      </Box>
    )
  )
}

export function NewThread($: EngineInterface, e: PaneInput) {
  const { Text, Button } = $.ui.resolve(e)
  return (
    <Button key="new" onPress={() => openComposer($, {})}>
      <Text color="suggestion">+ new thread</Text>
    </Button>
  )
}
