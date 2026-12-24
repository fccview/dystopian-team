import type { Picture } from '../../types'

const COLORS = [
  '#e5786d',
  '#e0a458',
  '#b5bd68',
  '#5fb98e',
  '#4fb3bf',
  '#6c9ef8',
  '#a78bfa',
  '#e07ab8',
]
const PICTURE_COLUMNS = 70
const PICTURE_ROWS = 22
const CELL_SHAPE = 2

export const FACE = { columns: 6, rows: 3 }

function hash(name: string): number {
  return [...name.toLowerCase()].reduce(
    (sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 16_777_619) >>> 0,
    2_166_136_261,
  )
}

export const colorOf = (name: string): string => COLORS[hash(name) % COLORS.length] ?? 'suggestion'

export function avatar(name: string): string[] {
  const bits = hash(`${name} face`)
  const isOn = (row: number, column: number) =>
    ((bits >>> (row * 3 + Math.min(column, 4 - column) + 5)) & 1) === 1
  const cell = (row: number, column: number) => {
    if (isOn(row, column)) return isOn(row + 1, column) ? '█' : '▀'
    return isOn(row + 1, column) ? '▄' : ' '
  }
  return [0, 2].map(row => [0, 1, 2, 3, 4].map(column => cell(row, column)).join(''))
}

export function fit({ width, height }: Picture, room: number): { columns: number; rows: number } {
  const widest = (PICTURE_ROWS * CELL_SHAPE * width) / height
  const columns = Math.min(PICTURE_COLUMNS, Math.max(10, room), widest)
  const rows = Math.round((columns * height) / width / CELL_SHAPE)
  return {
    columns: Math.max(1, Math.round(columns)),
    rows: Math.min(PICTURE_ROWS, Math.max(1, rows)),
  }
}
