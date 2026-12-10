// Native <dialog> helpers: focus is trapped by the browser, Escape closes, focus returns to the opener.
import { el } from '../lib/dom.js';

function mount(dialog, opener) {
  document.body.appendChild(dialog);
  const restore = () => {
    dialog.remove();
    if (opener && document.contains(opener) && typeof opener.focus === 'function') opener.focus();
  };
  dialog.addEventListener('close', restore, { once: true });
  dialog.showModal();
}

/** Yes/no confirmation. Resolves true only when the confirm button is pressed. */
export function confirmDialog({ title, body, confirmLabel, cancelLabel, danger = false }) {
  return new Promise((resolve) => {
    const opener = document.activeElement;
    let result = false;
    const dialog = el('dialog', { 'aria-labelledby': 'dlg-title' },
      el('h2', { id: 'dlg-title' }, title),
      body ? el('p', {}, body) : null,
      el('form', { method: 'dialog' },
        el('div', { class: 'card-actions' },
          el('button', { type: 'submit', class: `btn${danger ? ' danger' : ''}`, value: 'ok', onclick: () => { result = true; } }, confirmLabel),
          el('button', { type: 'submit', class: 'btn secondary', value: 'cancel' }, cancelLabel))));
    dialog.addEventListener('close', () => resolve(result), { once: true });
    mount(dialog, opener);
  });
}

/**
 * Generic dialog. build(close) returns the body Node. Returns { close }.
 * Escape and the backdrop-free close button both restore focus to the opener.
 */
export function openDialog({ title, build }) {
  const opener = document.activeElement;
  const dialog = el('dialog', { 'aria-labelledby': 'dlg-title' }, el('h2', { id: 'dlg-title' }, title));
  const close = () => dialog.close();
  dialog.appendChild(build(close));
  mount(dialog, opener);
  return { close };
}
