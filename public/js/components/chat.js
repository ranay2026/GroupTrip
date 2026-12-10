// One-to-one chat with an agent. Text is always inserted as text nodes. Replies are announced politely.
import { el } from '../lib/dom.js';
import { counter, friendlyError, remainingRepliesText } from '../lib/format.js';
import { LIMITS } from '../lib/limits.js';
import { agentTask, demoChat } from '../api.js';
import { loadChat } from '../data.js';
import { announce } from '../page.js';

const CANNED_TAG = 'Sample reply';

function bubble(role, name, content, tag = null) {
  return el('div', { class: `msg ${role}` },
    el('span', { class: 'who' }, role === 'user' ? 'You' : name, tag ? ` (${tag})` : ''),
    content);
}

/**
 * createChat({ card, tripId, demo, onClose })
 *   card = { key, name, own, privacyNote }
 */
export function createChat({ card, tripId, demo = false, privacyNote = '', onClose }) {
  const max = demo ? LIMITS.demoMessage : LIMITS.chatMessage;
  const heading = el('h2', { id: 'chat-heading', tabindex: '-1' }, `Chat with ${card.name}`);
  const log = el('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite', 'aria-label': `Messages with ${card.name}` });
  const empty = el('p', { class: 'muted' }, 'No messages yet. Ask something.');
  log.appendChild(empty);
  const input = el('textarea', { id: 'chat-input', rows: '3', 'aria-describedby': 'chat-count chat-note chat-error' });
  const count = el('p', { class: 'help', id: 'chat-count' }, counter(0, max));
  const note = el('p', { class: 'help', id: 'chat-note' }, demo ? `Up to ${max} characters. ${privacyNote}` : privacyNote);
  const quota = el('p', { class: 'help', id: 'chat-quota' }, demo ? 'Free demo replies are limited each day.' : '');
  const error = el('p', { class: 'error-text', id: 'chat-error', role: 'alert', hidden: true });
  const send = el('button', { type: 'submit', class: 'btn', id: 'chat-send' }, 'Send');
  let busy = false;

  function showError(msg) {
    error.textContent = msg;
    error.hidden = !msg;
  }
  function syncCount() {
    const n = input.value.length;
    count.textContent = counter(n, max);
    send.disabled = busy || n === 0 || n > max;
    if (n > max) showError(`Messages can be up to ${max} characters.`);
    else if (error.dataset.kind === 'length') showError('');
    error.dataset.kind = n > max ? 'length' : '';
  }
  input.addEventListener('input', syncCount);
  send.disabled = true;

  function append(node) {
    if (empty.isConnected) empty.remove();
    log.appendChild(node);
    log.scrollTop = log.scrollHeight;
  }

  const form = el('form', { novalidate: 'true' },
    el('div', { class: 'field' }, el('label', { for: 'chat-input' }, `Message to ${card.name}`), input, count, note, quota, error),
    send);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const message = input.value.trim();
    if (!message || message.length > max || busy) return;
    busy = true;
    send.disabled = true;
    showError('');
    announce(`${card.name} is thinking...`);
    try {
      if (demo) {
        const res = await demoChat(card.key, message);
        append(bubble('user', '', message));
        append(bubble('assistant', card.name, res.reply, res.canned ? CANNED_TAG : null));
        if (res.canned) {
          append(el('p', { class: 'muted small' }, 'Sign up to chat freely. ', el('a', { href: 'index.html' }, 'Sign in')));
        }
        quota.textContent = remainingRepliesText(res.remainingToday, res.perVisitorLimit || 5);
        announce(res.reply);
      } else {
        const res = await agentTask('chat', { tripId, agentKey: card.key, message });
        append(bubble('user', '', message));
        append(bubble('assistant', card.name, res.reply));
        announce(`${card.name}: ${res.reply}`);
      }
      input.value = '';
      delete form.dataset.dirty;
    } catch (err) {
      if (err.code === 'rate_limited' && !demo) {
        showError("You've reached the chat limit for this hour (30 messages). Try again later.");
      } else if (err.code === 'rate_limited') {
        showError(friendlyError(err));
      } else {
        showError(`${card.name} couldn't answer. Your message is still here. Try again.`);
      }
    } finally {
      busy = false;
      syncCount();
    }
  });
  input.addEventListener('input', () => { form.dataset.dirty = input.value ? 'true' : ''; });

  const node = el('section', { class: 'card', 'aria-labelledby': 'chat-heading' },
    el('div', { class: 'row between' },
      heading,
      el('button', { type: 'button', class: 'btn secondary small', onclick: () => onClose && onClose() }, 'Close')),
    log, form);

  if (!demo) {
    loadChat(tripId, card.key).then((rows) => {
      for (const r of rows) append(bubble(r.role === 'user' ? 'user' : 'assistant', card.name, r.content));
      log.scrollTop = log.scrollHeight;
    }).catch(() => { /* history is a nicety; the chat still works */ });
  }

  return { node, focus: () => heading.focus() };
}
