const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

const printed = value => {
  if (Array.isArray(value)) return value.map(printed).join('')
  return value === undefined || value === null || value === false ? '' : String(value)
}

export const html = ({ raw }, ...values) =>
  raw
    .map(part => part.replace(/\n\s*/g, ''))
    .map((part, index) => (index === 0 ? part : printed(values[index - 1]) + part))
    .join('')

export const escape = text => String(text).replace(/[&<>"']/g, letter => ENTITIES[letter])

export const counted = (count, one, many) => `${count} ${count === 1 ? one : many}`

export const capital = text => text[0].toUpperCase() + text.slice(1)

export const brief = text => (text.length > 220 ? `${text.slice(0, 220).trim()}...` : text)

export const show = (at, options) => new Date(at).toLocaleString('en-GB', options)

export const dayOf = at => show(at, { day: 'numeric', month: 'short', year: 'numeric' })

export const dateOf = at =>
  show(at, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
