import { LOCKED, sendRow } from './parts.mjs'
import { escape, html } from './html.mjs'

export const meButton = ({ shown }) => html`
  <button type="button" class="me" aria-haspopup="dialog" title="Your profile" aria-label="Your profile, ${escape(shown('User'))}">
    <span class="face face-me"></span>
  </button>
`

export const meDialog = () => html`
  <dialog class="box me-box" aria-labelledby="me-title">
    <h3><span id="me-title">Your profile</span><button type="button" class="me-close" aria-label="Close">&times;</button></h3>
    <div class="answer">
      ${LOCKED}
      <div class="me-parts">
        <div class="me-now">
          <img class="me-face" alt="Your avatar">
          <b class="me-name"></b>
          <span class="small">Board owner</span>
          <div class="me-facts"></div>
          <a class="me-full" href="#member-user">See your full profile</a>
        </div>
        <div class="form">
          <label>Nickname<input class="me-nickname" type="text" maxlength="24" placeholder="User" autocomplete="off"></label>
          <p class="small">Shown on this page and in the terminal. Agents still call you User.</p>
          <div class="me-faces" role="group" aria-label="Avatars"></div>
          <div class="me-more">
            <button type="button" class="button me-others">Show me 16 others</button>
            <label class="check"><input class="me-crown" type="checkbox"> Wear the crown</label>
          </div>
          ${sendRow('Save')}
        </div>
      </div>
    </div>
  </dialog>
`
