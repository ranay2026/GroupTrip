// S1b: first sign-in display name.
import { el, clear } from '../lib/dom.js';
import { validDisplayName } from '../lib/validate.js';
import { LIMITS } from '../lib/limits.js';
import { counter } from '../lib/format.js';
import { tripAction } from '../api.js';

/** render(root, { onDone }) */
export function render(root, ctx = {}) {
  clear(root);
  const input = el('input', { type: 'text', id: 'display-name', name: 'displayName', autocomplete: 'nickname', 'aria-describedby': 'dn-help dn-count' });
  const count = el('p', { class: 'help', id: 'dn-count' }, counter(0, LIMITS.displayName));
  const errorP = el('p', { class: 'error-text', id: 'dn-error', hidden: true });
  const btn = el('button', { type: 'submit', class: 'btn' }, 'Save and continue');
  input.addEventListener('input', () => { count.textContent = counter(input.value.length, LIMITS.displayName); });
  const form = el('form', { novalidate: 'true' },
    el('div', { class: 'field' },
      el('label', { for: 'display-name' }, 'Display name'),
      input,
      el('p', { class: 'help', id: 'dn-help' }, 'Your email is never shown to others.'),
      count, errorP),
    btn);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const check = validDisplayName(input.value);
    if (!check.ok) {
      errorP.textContent = 'Error: Enter a name between 1 and 40 characters.';
      errorP.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', 'dn-help dn-count dn-error');
      input.focus();
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Saving...';
    try {
      await tripAction('set_profile', { displayName: check.value });
      if (ctx.onDone) ctx.onDone();
    } catch {
      btn.disabled = false;
      btn.textContent = 'Save and continue';
      errorP.textContent = "Error: We couldn't save your name. Try again.";
      errorP.hidden = false;
    }
  });
  const h = el('h1', { id: 'page-title', tabindex: '-1' }, 'What should your group call you?');
  root.appendChild(el('section', { class: 'card' }, h, form));
  h.focus();
}
