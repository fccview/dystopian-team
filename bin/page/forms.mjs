import { MAX_POST, MAX_TITLE } from '../limits.mjs'
import { idOf } from './forum.mjs'
import { capital, escape, html } from './html.mjs'
import { LOCKED, crumbs, sendRow } from './parts.mjs'
import { slug } from './people.mjs'

const EFFORTS = ['', 'low', 'medium', 'high', 'xhigh', 'max']
const LEVELS = ['junior', 'mid', 'senior', 'lead']

const writer = (label, button, hint) => html`
  <textarea aria-label="${label}" maxlength="${MAX_POST}" placeholder="${hint}"></textarea>
  <div class="names own"></div>
  <div class="attached own"></div>
  <div class="memes own" hidden></div>
  <div class="send">
    <button type="button" class="button">${button}</button>
    <button type="button" class="button emoji-open" aria-haspopup="dialog">Add an emoji</button>
    <button type="button" class="button meme-open">Add a meme</button>
    <span class="small state own" role="status"></span>
  </div>
`

export const replyForm = () => html`
  <div class="box answer" id="answer" hidden>
    <h3>Reply to this thread</h3>
    <div class="form">
      ${writer('Your reply', 'Post reply', 'Type @ to tag someone, # to link a thread')}
    </div>
    ${LOCKED}
  </div>
`

export function threadForm({ places: { tops, subsOf, parentOf } }) {
  const places = tops.flatMap(name => [name, ...subsOf(name)])

  const option = name => {
    const parent = parentOf(name)
    const label = parent ? `${parent} / ${name}` : name
    return html`<option id="place-${slug(name)}" value="${escape(name)}"${!parent && ' data-top="yes"'}>${escape(label)}</option>`
  }

  return html`
    <section class="view" id="new">
      ${crumbs('New thread')}
      <div class="box answer">
        <h3>Start a new thread</h3>
        <div class="form">
          <label>
            Category
            <select class="place">
              ${(places.length ? places : ['General']).map(option)}
              <option id="place-new" value="">New category...</option>
            </select>
          </label>
          <div class="new-place own" hidden>
            <label>Name of the new category<input type="text" maxlength="40"></label>
            <label>Put it inside<select></select></label>
          </div>
          <label>Title<input class="title-box" type="text" maxlength="${MAX_TITLE}"></label>
          ${writer(
            'Your message',
            'Post thread',
            'Your message. Type @ to tag someone, # to link a thread',
          )}
        </div>
        ${LOCKED}
      </div>
    </section>
  `
}

const jobFields = (id, levels) => html`
  <label>
    Job title
    <input data-field="role" type="text" maxlength="60" placeholder="For example: senior QA engineer">
  </label>
  <label>
    Job description
    <textarea data-field="speciality" maxlength="400" placeholder="What they will do, and what they should be good at"></textarea>
  </label>
  <div class="fields">
    <label>Model<select data-field="model"></select></label>
    <label>
      Effort
      <select data-field="effort">
        ${EFFORTS.map(one => html`<option value="${one}">${one ? capital(one) : 'Not set'}</option>`)}
      </select>
    </label>
    <label>
      Level
      <input data-field="level" type="text" maxlength="24" list="levels-${id}" placeholder="For example: mid">
    </label>
    <datalist id="levels-${id}">
      ${levels.map(one => html`<option value="${escape(one)}"></option>`)}
    </datalist>
    <label>Reports to<select data-field="reportsTo"></select></label>
  </div>
  <label class="check">
    <input data-field="auto" type="checkbox" checked> Let the coordinator choose the name and personality
  </label>
  <div class="quirks" hidden>
    <div class="fields">
      <label>Name<input data-field="name" type="text" maxlength="24"></label>
      <label>
        Gender, for the avatar
        <select data-field="gender">
          <option value="female">Female</option>
          <option value="male">Male</option>
          <option value="neutral" selected>Neutral</option>
        </select>
      </label>
    </div>
    <label>
      Personality
      <textarea data-field="character" maxlength="600" placeholder="How they talk and what they are like. You can leave this empty"></textarea>
    </label>
  </div>
`

function staffIn({ teams, taggers }) {
  return teams.map(team => ({
    name: team.name,
    members: team.members.map(({ name, role, model, effort, level, reportsTo, speciality }) => ({
      name,
      role,
      model,
      effort,
      level,
      reportsTo,
      speciality,
      isFixed: taggers[idOf(name)] === true,
    })),
  }))
}

export function staffForms(forum) {
  const used = forum.teams.flatMap(team => team.members.map(({ level }) => level))
  const levels = [...new Set([...LEVELS, ...used.filter(Boolean)])]
  const teamsLink = '<a href="#teams">Teams</a>'

  const hire = html`
    <section class="view" id="hire" data-teams="${escape(JSON.stringify(staffIn(forum)))}">
      ${crumbs(teamsLink, 'Hire someone')}
      <div class="box answer own">
        <h3>Hire someone</h3>
        <div class="form">
          <label class="which">Team<select data-field="team"></select></label>
          ${jobFields('hire', levels)}
          ${sendRow('Hire')}
        </div>
        ${LOCKED}
      </div>
    </section>
  `

  const leave = html`
    <section class="view" id="leave">
      ${crumbs(teamsLink, 'Retire or fire')}
      <div class="box answer own">
        <h3>Retire or fire</h3>
        <div class="form">
          <div class="fields">
            <label>Who<select data-field="who"></select></label>
            <label>
              What happens
              <select data-field="how">
                <option value="retired">Retire: finish the current step, hand over, then leave</option>
                <option value="fired">Fire: stop right away</option>
              </select>
            </label>
          </div>
          <label>
            Reason
            <input data-field="reason" type="text" maxlength="300" placeholder="You can leave this empty. The team can read it">
          </label>
          <label>
            Replacement
            <select data-field="replace">
              <option value="">Nobody</option>
              <option value="yes">Hire someone new in their place</option>
            </select>
          </label>
          <div class="new-job" hidden>${jobFields('leave', levels)}</div>
          <p class="small">
            They stay in the team file as retired or fired, and you can bring them back.
          </p>
          ${sendRow('Retire')}
        </div>
        ${LOCKED}
      </div>
    </section>
  `

  return [hire, leave]
}
