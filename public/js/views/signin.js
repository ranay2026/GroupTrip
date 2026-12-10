// S1: magic-link sign-in card.
import { el, clear } from '../lib/dom.js';
import { validEmail } from '../lib/validate.js';
import { sendMagicLink } from '../auth.js';

/** render(root, { next, invite, expired, notice }) */
export function render(root, ctx = {}) {
  let timer = null;
  const dispose = () => clearInterval(timer);

  function formView(prefill = '') {
    clearInterval(timer);
    clear(root);
    const input = el('input', { type: 'email', id: 'email', name: 'email', autocomplete: 'email', inputmode: 'email', required: true, value: prefill, 'aria-describedby': 'email-help' });
    const errorP = el('p', { class: 'error-text', id: 'email-error', hidden: true });
    const sendBtn = el('button', { type: 'submit', class: 'btn', id: 'send-btn' }, 'Send magic link');
    const form = el('form', { novalidate: 'true' },
      el('div', { class: 'field' },
        el('label', { for: 'email' }, 'Email'),
        input,
        el('p', { class: 'help', id: 'email-help' }, "We'll email you a link. No password."),
        errorP),
      sendBtn);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const check = validEmail(input.value);
      if (!check.ok) {
        errorP.textContent = 'Error: Enter a valid email address, like name@example.com.';
        errorP.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', 'email-help email-error');
        input.focus();
        return;
      }
      errorP.hidden = true;
      input.removeAttribute('aria-invalid');
      sendBtn.disabled = true;
      sendBtn.textContent = 'Sending...';
      sendBtn.setAttribute('aria-busy', 'true');
      const { error } = await sendMagicLink(check.value, ctx.next).catch((e) => ({ error: e }));
      if (error) {
        sendBtn.disabled = false;
        sendBtn.textContent = 'Send magic link';
        sendBtn.removeAttribute('aria-busy');
        errorP.textContent = "Error: We couldn't send the link just now. Wait a minute and try again.";
        errorP.hidden = false;
        input.setAttribute('aria-describedby', 'email-help email-error');
        return;
      }
      sentView(check.value);
    });
    const notes = [];
    if (ctx.invite) notes.push(el('p', { class: 'banner' }, "You've been invited to a trip. Sign in to join."));
    if (ctx.expired) notes.push(el('p', { class: 'banner warning', role: 'alert' }, 'That sign-in link has expired. Send a new one.'));
    if (ctx.notice) notes.push(el('p', { class: 'banner' }, ctx.notice));
    root.appendChild(el('section', { class: 'card', 'aria-labelledby': 'signin-h' },
      el('h2', { id: 'signin-h' }, 'Sign in'), notes, form));
  }

  function sentView(email) {
    clear(root);
    let left = 30;
    const again = el('button', { type: 'button', class: 'btn secondary', disabled: true }, `Send again in ${left}s`);
    const h = el('h2', { id: 'sent-h', tabindex: '-1' }, 'Check your email');
    root.appendChild(el('section', { class: 'card', 'aria-labelledby': 'sent-h' },
      h,
      el('p', {}, `We sent a sign-in link to ${email}. Open it on this device.`),
      el('div', { class: 'card-actions' },
        el('button', { type: 'button', class: 'btn secondary', onclick: () => formView() }, 'Use a different email'),
        again)));
    h.focus();
    timer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(timer);
        again.disabled = false;
        again.textContent = 'Send again';
        again.onclick = async () => {
          again.disabled = true;
          const { error } = await sendMagicLink(email, ctx.next).catch((e) => ({ error: e }));
          again.textContent = error ? "Couldn't send. Try again in a minute." : 'Sent. Check your email.';
          setTimeout(() => { again.disabled = false; again.textContent = 'Send again'; }, 30000);
        };
      } else again.textContent = `Send again in ${left}s`;
    }, 1000);
  }

  formView();
  return dispose;
}
