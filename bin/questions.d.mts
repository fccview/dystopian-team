import type { Message, Thread } from '../types'

type Asked = { thread: Thread; post: Message; place: number; at: string }

export const MIN_OPTIONS: number
export const MAX_OPTIONS: number
export function choiceOf(option: string, index: number): string
export function answerStart(post: Message): string
export function pickedAnswer(post: Message, index: number): string
export function answerTo(thread: Thread, post: Message): number | null
export function isOpen(thread: Thread, post: Message): boolean
export function openQuestions(threads: Thread[]): Asked[]
