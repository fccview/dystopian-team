import { MAX_LINES, MAX_SKILLS, MAX_TEXT, SECTIONS } from '../minds.mjs'
import { PERSON } from './forum.mjs'
import { dateOf, dayOf, escape, html } from './html.mjs'
import { LOCKED, NOT_EDITABLE, crumbs } from './parts.mjs'
import { slug } from './people.mjs'

const KINDS = Object.keys(SECTIONS)
const EMPTY_ROW = '<tr><td>Nothing here yet.</td></tr>'

const linesOf = (kind, lines) => lines.filter(({ section }) => section === kind)

const changeButtons = (name, what) => {
  const data = escape(JSON.stringify({ name, ...what }))
  return html`
    <span class="mind-tools">
      <a class="button mind-edit" href="#mind" data-mind="${data}">Edit</a>
      <button type="button" class="button mind-drop" data-mind="${data}">Delete</button>
    </span>
  `
}

export const skillButtons = (owner, { name, about, body }) =>
  changeButtons(owner, { skill: name, about, text: body, label: 'Skill' })

export const skillId = (owner, { name }) => `skill-${slug(owner)}-${name}`

export function memoryParts({ board, byId, download, minds, user, format }) {
  const whereOf = ({ thread }, session) => {
    if (!thread) return ''
    return session === board && byId.has(thread)
      ? ` <a class="small" href="#thread-${thread}">thread ${thread}</a>`
      : ` <span class="small">thread ${thread}</span>`
  }

  const memo = (name, line, session) => {
    const { id, section, about, text } = line
    const subject = section === 'coworker' ? user(about) : about && escape(about)
    const label = SECTIONS[section].label
    return html`
      <div class="mind-line">
        <div>${subject && `<b>${subject}</b>: `}${escape(text)}${whereOf(line, session)}</div>
        ${changeButtons(name, { session, line: id, text, label })}
      </div>
    `
  }

  const sessionBox = (name, { board: session, lines, checks }, isShown) => {
    const kinds = KINDS.filter(kind => linesOf(kind, lines).length)
    const last = checks.at(-1)

    const list = kind => html`
      <h4>${SECTIONS[kind].label}</h4>
      <ul class="memo">
        ${linesOf(kind, lines).map(line => html`<li>${memo(name, line, session)}</li>`)}
      </ul>
    `

    return html`
      <div class="session" data-session="${escape(session)}"${!isShown && ' hidden'}>
        ${lines.length ? kinds.map(list) : '<p>Nothing saved in this session yet.</p>'}
        ${
          last &&
          html`<p class="small">Said nothing was worth saving on ${dateOf(last.at)}: ${escape(last.reason)}</p>`
        }
      </div>
    `
  }

  const sessionsOf = id => {
    const { sessions = [] } = minds[id] ?? {}
    const isNow = other => other.board === board
    const now = sessions.find(isNow) ?? { board, lines: [], checks: [] }
    return [now, ...sessions.filter(other => !isNow(other))]
  }

  const sessionPicker = (name, sessions) => {
    const labelOf = ({ board: session, savedAt, label }) => {
      if (session === board) return 'This session'
      return `${dayOf(savedAt)}${label ? `: ${label.slice(0, 70)}` : ''}`
    }

    const option = other =>
      html`<option value="${escape(other.board)}">${escape(labelOf(other))} (${other.lines.length})</option>`

    return html`
      <label>
        Session <select class="mind-session" id="session-${slug(name)}">${sessions.map(option)}</select>
      </label>
    `
  }

  const memoryBox = (name, sessions) => {
    const used = `${sessions[0].lines.length} of ${MAX_LINES} lines used in this session.`
    return html`
      <div class="box minds" id="memory-${slug(name)}">
        <h3>Memory</h3>
        <div class="stats">
          <div class="mind-top">
            <span class="small">${used} Only ${escape(name)} writes here, and you can correct it</span>
            ${sessions.length > 1 && sessionPicker(name, sessions)}
          </div>
          ${sessions.map((other, index) => sessionBox(name, other, index === 0))}
          ${sessions.some(({ lines }) => lines.length) && NOT_EDITABLE}
        </div>
      </div>
    `
  }

  const skillText = body =>
    body
      .split(/^(#{1,4} .*)$/m)
      .map((part, index) =>
        index % 2 ? `<h4>${escape(part.replace(/^#+ /, ''))}</h4>` : format(part.trim()),
      )
      .join('')

  const skillDetails = (owner, skill) => {
    const { name, about, body, session, updated } = skill
    const isNew = session === board && ' <span class="new-skill">New or changed</span>'
    return html`
      <details id="${skillId(owner, skill)}">
        <summary><b>${escape(name)}</b>${isNew} ${escape(about)}</summary>
        <div class="text">
          ${skillText(body)}
          <div class="mind-line small">
            <div>${updated && `Updated ${dateOf(updated)}`}</div>
            ${skillButtons(owner, skill)}
          </div>
        </div>
      </details>
    `
  }

  const skillsBox = (name, skills) => {
    const list = skills.length
      ? skills.map(skill => skillDetails(name, skill))
      : '<p>No skills yet.</p>'

    return html`
      <div class="box" id="skills-${slug(name)}">
        <h3>Skills (${skills.length} of ${MAX_SKILLS})</h3>
        <div class="stats skills">${list}${skills.length > 0 && NOT_EDITABLE}</div>
      </div>
    `
  }

  const mindPanes = ({ id, name }) => {
    if (!download || id === PERSON) return []
    const sessions = sessionsOf(id)
    const { skills = [] } = minds[id] ?? {}
    return [
      ['Memory', sessions[0].lines.length, memoryBox(name, sessions)],
      ['Skills', skills.length, skillsBox(name, skills)],
    ]
  }

  return { memo, sessionsOf, mindPanes }
}

export function memoryView(forum) {
  const { people, everyone, isHere, board, minds, nameCell, memo, sessionsOf } = forum
  const nowOf = ({ id }) => sessionsOf(id)[0]
  const skilled = everyone.filter(({ id }) => minds[id]?.skills.length)
  const blank = people.filter(one => one.id !== PERSON && isHere(one) && !nowOf(one).lines.length)

  const partButton = (part, label, isPressed = false) =>
    html`<button type="button" class="button" data-part="${part}" aria-pressed="${isPressed ? 'true' : 'false'}">${label}</button>`

  const table = ({ kind, isEmpty, caption, rows }) => html`
    <table class="box mind-kind" data-kind="${kind}"${isEmpty && ' data-empty'}>
      <caption>${caption}</caption>
      <tbody>${rows.length ? rows : EMPTY_ROW}</tbody>
    </table>
  `

  const kindTable = kind => {
    const rows = everyone.flatMap(one =>
      linesOf(kind, nowOf(one).lines).map(
        line => html`<tr>${nameCell(one.name)}<td>${memo(one.name, line, board)}</td></tr>`,
      ),
    )

    const caption = `${SECTIONS[kind].label} (${rows.length})`
    return table({ kind, isEmpty: !rows.length, caption, rows })
  }

  const skillRow = (one, skill) => html`
    <tr>
      ${nameCell(one.name)}
      <td>
        <div class="mind-line">
          <div>
            <a class="title" href="#${skillId(one.name, skill)}">${escape(skill.name)}</a>
            <div class="small">${escape(skill.about)}</div>
          </div>
          ${skillButtons(one.name, skill)}
        </div>
      </td>
    </tr>
  `

  const skillsTable = () => {
    const rows = skilled.flatMap(one => minds[one.id].skills.map(skill => skillRow(one, skill)))
    const note = '<span>These stay with each member in every session</span>'
    const caption = `Skills (${rows.length})${note}`
    return table({ kind: 'skills', isEmpty: !rows.length, caption, rows })
  }

  const blankRow = one => {
    const last = nowOf(one).checks.at(-1)

    const why = last
      ? `Nothing worth saving: ${escape(last.reason)}`
      : 'Not asked, or still working'

    return html`<tr>${nameCell(one.name)}<td>${why}</td></tr>`
  }

  return html`
    <section class="view" id="memory">
      ${crumbs('Memory')}
      <div class="read-row">
        <div class="kinds own" role="group" aria-label="Part of the memory">
          ${partButton('', 'Everything', true)}
          ${KINDS.map(kind => partButton(kind, SECTIONS[kind].label))}
          ${partButton('skills', 'Skills')}
        </div>
      </div>
      ${NOT_EDITABLE}
      ${KINDS.map(kindTable)}
      ${skillsTable()}
      ${
        blank.length > 0 &&
        table({
          kind: '',
          caption: `Nothing saved in this session (${blank.length})`,
          rows: blank.map(blankRow),
        })
      }
    </section>
  `
}

export const mindForm = () => html`
  <section class="view" id="mind">
    ${crumbs('<a href="#memory">Memory</a>', 'Edit')}
    <div class="box answer own">
      <h3>Edit</h3>
      <div class="form">
        <label class="mind-about">When to use it<input type="text" maxlength="${MAX_TEXT}"></label>
        <label><span class="mind-label"></span><textarea></textarea></label>
        <div class="send">
          <button type="button" class="button">Save</button>
          <span class="small state" role="status"></span>
          <button type="button" class="button drop">Delete</button>
        </div>
      </div>
      ${LOCKED}
    </div>
  </section>
`
