import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { POLL_MS, afterTool, beforeTool, pollForAgents } from '../../core/events'
import { readUsers, updateTyped } from '../../core/state'
import { boardIdFor } from '../../scripts/ids.mjs'
import {
  boardOf,
  boardPath,
  engineFor,
  forumFor,
  runScript,
  startWith,
  turn,
  writeFile,
} from './engine'
import type { Forum, Host } from './engine'
import { ask, boardsFolder, doorOf, register, trustedKeys, vouch } from './keys'
import { PORT } from './port.mjs'
import { FORUM } from './rpc'
import type { Server, Session, ToolDone } from './types'

const PATHS = ['command', 'path', 'filePath', 'file_path']

type Place = { forum: Forum; sessionID: string; agentId?: string }

export default {
  id: 'dystopian-team',
  async setup(server: Server) {
    const forums = new Map<string, Forum>()
    const places = new Map<string, Promise<Place>>()
    const inner = new Map<string, string[]>()

    void runScript('update').catch(() => undefined)

    const door = doorOf()
    const host: Host = {
      send: (sessionID, text) => server.session.synthetic({ sessionID, text }),
      prompt: async () => undefined,
      toast: () => undefined,
      open: () => undefined,
      ran: () => undefined,
    }
    startWith(host.send)

    const trust = (forum: Forum) =>
      updateTyped(engineFor(host, forum), () => trustedKeys(forum.board, door.keys))

    const get = (sessionID: string) => server.session.get({ sessionID })

    const forumOf = async (root: Session) => {
      const board = await boardOf(get, root)
      const forum = forums.get(board) ?? forumFor(board)
      forums.set(board, forum)
      door.forums.set(forum.board, async () => ({
        users: await readUsers(engineFor(host, forum)),
        agents: [...forum.agents.values()],
      }))
      return forum
    }

    const find = async (sessionID: string): Promise<Place> => {
      const session = await get(sessionID)
      let root = session
      while (root.parentID) root = await get(root.parentID)
      const forum = await forumOf(root)
      if (root.id === sessionID) return { forum, sessionID }
      forum.agents.set(sessionID, {
        id: sessionID,
        type: session.agent ?? 'general',
        cwd: session.location.directory,
        status: 'running',
      })
      return { forum, sessionID, agentId: sessionID }
    }

    const link = ({ forum: { board }, sessionID }: Place) => {
      const own = boardIdFor('opencode', sessionID)
      if (own === board || !existsSync(boardPath(board))) return
      const path = join(boardsFolder(), 'sessions', own)
      if (!existsSync(path)) writeFile(path, board)
    }

    const placeOf = async (sessionID: string) => {
      const known = places.get(sessionID) ?? find(sessionID)
      places.set(sessionID, known)
      known.catch(() => places.delete(sessionID))
      const place = await known
      link(place)
      return place
    }

    const addNotes = async (event: ToolDone) => {
      const command = typeof event.input.command === 'string' ? event.input.command : ''
      if (event.codemode) {
        inner.set(event.messageID, [...(inner.get(event.messageID) ?? []), command])
        return
      }
      const commands = [command, ...(inner.get(event.messageID) ?? [])].filter(Boolean).join('\n')
      inner.delete(event.messageID)
      const content = event.result?.content
      if (event.status !== 'completed' || !content) return
      const { forum, agentId } = await placeOf(event.sessionID)
      const added = await turn(forum, async () => {
        await trust(forum)
        return afterTool(engineFor(host, forum), { agentId, command: commands })
      })
      if (!added.length) return
      const notes = added.map(text => ({ type: 'text' as const, text }))
      event.result = { ...event.result, content: [...content, ...notes] }
    }

    const look = async (forum: Forum) => {
      const $ = engineFor(host, forum)
      await trust(forum)
      await pollForAgents($, await $.agent.list())
    }

    let isLooking = false
    const timer = setInterval(() => {
      if (isLooking) return
      isLooking = true
      const open = [...forums.values()].filter(({ board }) => existsSync(boardPath(board)))
      void Promise.allSettled(open.map(forum => turn(forum, () => look(forum)))).finally(() => {
        isLooking = false
      })
    }, POLL_MS)

    await server.shell.hook('create.before', event => {
      event.env.CLAUDE_CODE_SESSION_ID = ''
      event.env.DYSTOPIAN_PORT = PORT.id
    })

    await server.rpc.register(FORUM, {
      register: async ({ publicKey = '' }) => ({ isTaken: register(door, publicKey) }),
      ask: async ({ publicKey = '' }) => {
        ask(door, publicKey)
        return {}
      },
      vouch: async ({ code = '', voucher = '', signature = '' }) => ({
        isTaken: vouch(door, code, voucher, signature),
      }),
      people: async ({ board = '' }) => {
        const known = await door.forums.get(board)?.()
        return { users: {}, agents: [], ...known, keys: [...door.keys] }
      },
    })

    await server.session.hook('context', async ({ sessionID }) => {
      door.isShut = true
      await placeOf(sessionID).catch(() => undefined)
    })

    await server.tool.hook('execute.before', async event => {
      door.isShut = true
      const place = await placeOf(event.sessionID).catch(() => null)
      if (!place) return
      const { forum, agentId } = place
      const command = typeof event.input.command === 'string' ? event.input.command : ''
      const reads = PATHS.map(key => event.input[key])
      const { refused, timeout } = await turn(forum, () =>
        beforeTool(engineFor(host, forum), { agentId, command, reads }),
      )
      if (refused) throw new Error(refused)
      if (timeout) event.input = { ...event.input, timeout }
    })

    await server.tool.hook('execute.after', event => addNotes(event).catch(() => undefined))

    const stop = new AbortController()
    void (async () => {
      for await (const { type, data } of server.event.subscribe({ signal: stop.signal })) {
        if (!type.startsWith('session.execution.') || !data?.sessionID) continue
        door.isShut = true
        const known = await places.get(data.sessionID)?.catch(() => null)
        const agent = known?.forum.agents.get(data.sessionID)
        if (agent) agent.status = type.endsWith('.started') ? 'running' : 'completed'
      }
    })().catch(() => undefined)

    return () => {
      clearInterval(timer)
      stop.abort()
    }
  },
}
