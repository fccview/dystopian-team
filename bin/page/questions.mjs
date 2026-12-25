import {
  answerStart,
  answerTo,
  choiceOf,
  isOpen,
  openQuestions,
  pickedAnswer,
} from '../questions.mjs'
import { counted, dateOf, escape, html } from './html.mjs'
import { LOCKED, sendRow } from './parts.mjs'

export function questionParts(forum) {
  const { threads, download, user, face, inline, format, roleOf } = forum

  const choices = (thread, post) => html`
    <div class="ask-do own" data-thread="${thread.id}">
      ${post.question.options.map(
        (option, index) =>
          html`<button type="button" class="button" data-answer="${escape(pickedAnswer(post, index))}">${escape(choiceOf(option, index))}</button>`,
      )}
      <details>
        <summary class="button">Other</summary>
        <textarea aria-label="Your answer to ${escape(post.from)}" placeholder="Write your own answer, or pick one and add to it" data-start="${escape(answerStart(post))}"></textarea>
        ${sendRow('Send answer')}
      </details>
      <span class="small ask-state" role="status"></span>
    </div>
  `

  const stateOf = (thread, post) => {
    if (post.withdrawn) return 'Taken back, no answer needed'
    const place = answerTo(thread, post)
    if (place) return `Answered in <a href="#thread-${thread.id}-post-${place}">#${place}</a>`
    return 'Waiting for an answer'
  }

  const question = (thread, post) => {
    if (!post.question) return ''
    const canAnswer = download && isOpen(thread, post)
    const { blocks, options } = post.question
    return html`
      <div class="ask${canAnswer && ' waiting'}">
        <p><b>Blocked until answered:</b> ${inline(forum.voiced(blocks))}</p>
        ${canAnswer && choices(thread, post)}
        <ul class="ask-options${canAnswer && ' locked'}">
          ${options.map((option, index) => html`<li>${escape(choiceOf(option, index))}</li>`)}
        </ul>
        <p class="small${canAnswer && ' locked'}">${stateOf(thread, post)}</p>
      </div>
    `
  }

  const row = ({ thread, post, place }) => html`
    <article class="ask-row" id="ask-${escape(post.key)}" data-ask="${escape(`${post.from} has a question for you`)}">
      <div class="ask-who">
        ${face(post.from)}
        <div>
          <b>${user(post.from)}</b> <span class="small">${escape(roleOf(post.from))}</span>
          <div class="small">
            In <a href="#thread-${thread.id}-post-${place}">${escape(thread.title)}</a>, ${dateOf(post.at)}
          </div>
        </div>
      </div>
      <div class="text">${format(post.text)}</div>
      ${question(thread, post)}
    </article>
  `

  const questionList = () => {
    const open = openQuestions(threads)
    return html`
      <div id="asks"${!open.length && ' hidden'}>
        ${
          open.length > 0 &&
          html`
            <div class="box asks">
              <h3>Questions for you<span>${counted(open.length, 'agent is', 'agents are')} blocked until you answer</span></h3>
              ${LOCKED}
              ${open.map(row)}
            </div>
          `
        }
      </div>
    `
  }

  return { question, questionList }
}
