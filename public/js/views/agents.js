// S10: agent cards, one-to-one chat, whole-panel mode (client-driven, facilitator last). Capped chat only in the demo.
import { el, clear } from '../lib/dom.js';
import { loadAnswers, loadPanels } from '../data.js';
import { agentTask } from '../api.js';
import { AGENT_MODELS } from '../lib/constants.js';
import { agentCards, chatPrivacyNote, AGENTS_NOTE } from '../lib/agents-info.js';
import { agentLabel, groupPanels, panelSteps, counter, friendlyError } from '../lib/format.js';
import { LIMITS } from '../lib/limits.js';
import { formatDateTime } from '../lib/dates.js';
import { createChat } from '../components/chat.js';
import { createProgress } from '../components/progress-list.js';
import { userLocale } from '../components/price.js';
import { mountView } from '../components/view-kit.js';
import { announce } from '../page.js';

export function render(root, ctx) {
  const models = (ctx.config && ctx.config.models) || AGENT_MODELS;
  const locale = userLocale();
  let mode = 'chat';
  let chatSlot;
  let panelSlot;

  async function load() {
    const sc = await ctx.scope();
    if (ctx.demo) return { ...sc, answers: [], panels: [] };
    const [answers, rows] = await Promise.all([loadAnswers(ctx.tripId), loadPanels(ctx.tripId).catch(() => [])]);
    return { ...sc, answers, panels: groupPanels(rows) };
  }

  function replyBubble(label, content) {
    return el('div', { class: 'msg' }, el('span', { class: 'who' }, label), content);
  }

  function openChat(d, card) {
    clear(chatSlot);
    const chat = createChat({
      card, tripId: ctx.tripId, demo: ctx.demo, privacyNote: chatPrivacyNote(card),
      onClose: () => { clear(chatSlot); const b = document.getElementById(`chat-btn-${card.key}`); if (b) b.focus(); },
    });
    chatSlot.appendChild(chat.node);
    chat.focus();
  }

  function cardNode(d, card) {
    return el('section', { class: 'card', 'aria-labelledby': `agent-${card.key}` },
      el('h2', { id: `agent-${card.key}` }, card.name),
      el('p', {}, el('strong', {}, 'Role: '), card.role),
      card.model ? el('p', {}, el('strong', {}, 'Model: '), card.model) : null,
      el('p', {}, el('strong', {}, 'What it can see: '), card.sees),
      el('button', {
        type: 'button', class: 'btn secondary', id: `chat-btn-${card.key}`, 'aria-label': `Chat with ${card.name}`,
        onclick: () => { mode = 'chat'; syncMode(); openChat(d, card); },
      }, 'Chat'));
  }

  // ----- whole panel -----
  async function runSteps(d, panelId, steps, have) {
    const members = d.activeMembers;
    const progress = createProgress(steps.map((s) => ({
      key: s.agentKey, label: s.label, status: have.has(s.agentKey) ? 'done' : 'waiting',
    })), { mode: 'panel', unit: 'agents' });
    const replies = el('div', { 'aria-live': 'polite' });
    const holder = el('div', {}, progress.node, replies);
    panelSlot.appendChild(holder);
    for (const s of steps) {
      if (have.has(s.agentKey)) continue;
      progress.set(s.agentKey, 'running');
      try {
        if (s.kind === 'summary') {
          const res = await agentTask('panel_summary', { tripId: ctx.tripId, panelId });
          replies.appendChild(el('h3', {}, 'Summary from the facilitator'));
          replies.appendChild(replyBubble(agentLabel('facilitator'), res.reply));
        } else {
          const res = await agentTask('panel_reply', { tripId: ctx.tripId, panelId, agentKey: s.agentKey });
          replies.appendChild(replyBubble(agentLabel(s.agentKey, members, d.memberId), res.reply));
        }
        progress.set(s.agentKey, 'done');
      } catch {
        progress.set(s.agentKey, 'failed');
        if (s.kind === 'summary') replies.appendChild(el('p', { class: 'muted' }, 'No answer from Maya this time.'));
      }
    }
    holder.appendChild(el('p', { class: 'muted small' }, 'Saved for you only.'));
  }

  function panelForm(d) {
    const q = el('textarea', { id: 'panel-q', rows: '3', 'aria-describedby': 'panel-count panel-error' });
    const count = el('p', { class: 'help', id: 'panel-count' }, counter(0, LIMITS.chatMessage));
    const err = el('p', { class: 'error-text', id: 'panel-error', role: 'alert', hidden: true });
    const btn = el('button', { type: 'submit', class: 'btn', id: 'ask-panel', disabled: true }, 'Ask the panel');
    const answered = d.answers.length;
    q.addEventListener('input', () => {
      count.textContent = counter(q.value.length, LIMITS.chatMessage);
      btn.disabled = !q.value.trim() || q.value.length > LIMITS.chatMessage;
      err.hidden = q.value.length <= LIMITS.chatMessage;
      if (!err.hidden) err.textContent = `Messages can be up to ${LIMITS.chatMessage} characters.`;
      form.dataset.dirty = q.value ? 'true' : '';
    });
    const form = el('form', { novalidate: 'true' },
      el('div', { class: 'field' }, el('label', { for: 'panel-q' }, 'Question for the whole panel'), q, count, err),
      btn);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const question = q.value.trim();
      if (!question || question.length > LIMITS.chatMessage) return;
      btn.disabled = true;
      err.hidden = true;
      announce('Starting the panel...');
      try {
        const res = await agentTask('panel_start', { tripId: ctx.tripId, question });
        clear(panelSlot);
        panelSlot.appendChild(el('h3', {}, 'This question'));
        panelSlot.appendChild(el('p', { class: 'pasted' }, question));
        q.value = '';
        delete form.dataset.dirty;
        count.textContent = counter(0, LIMITS.chatMessage);
        await runSteps(d, res.panelId, res.steps, new Set());
      } catch (e) {
        err.textContent = e.code === 'rate_limited'
          ? `A panel question uses up to ${answered + 2} messages and would go over this hour's limit. Try again later.`
          : friendlyError(e, "The panel couldn't start. Your question is still here. Try again.");
        err.hidden = false;
        btn.disabled = false;
      }
    });
    return form;
  }

  function savedPanels(d) {
    if (!d.panels.length) return null;
    const answeredIds = d.answers.map((a) => a.member_id);
    return el('details', { class: 'section' }, el('summary', {}, `Earlier panel questions (${d.panels.length})`),
      d.panels.map((p) => {
        const incomplete = !p.summary;
        const box = el('div', { class: 'card' },
          el('h3', {}, p.question),
          el('p', { class: 'muted small' }, formatDateTime(p.createdAt, locale)),
          p.replies.map((r) => replyBubble(agentLabel(r.agentKey, d.members, d.memberId), r.content)),
          p.summary ? el('div', {}, el('h4', {}, 'Summary from the facilitator'), replyBubble(agentLabel('facilitator'), p.summary.content)) : null,
          incomplete ? el('div', {}, el('p', { class: 'muted' }, 'This panel did not finish.'),
            el('button', {
              type: 'button', class: 'btn secondary small',
              onclick: async () => {
                clear(panelSlot);
                mode = 'panel';
                syncMode();
                const steps = panelSteps(d.activeMembers, answeredIds, d.memberId);
                await runSteps(d, p.panelId, steps, new Set(p.replies.map((r) => r.agentKey)));
              },
            }, 'Continue this panel')) : null);
        return box;
      }));
  }

  function syncMode() {
    const chatBox = document.getElementById('mode-chat-area');
    const panelBox = document.getElementById('mode-panel-area');
    if (chatBox) chatBox.hidden = mode !== 'chat';
    if (panelBox) panelBox.hidden = mode !== 'panel';
    const r = document.getElementById(mode === 'chat' ? 'mode-chat' : 'mode-panel');
    if (r) r.checked = true;
  }

  function build(d) {
    const cards = agentCards(d.activeMembers, d.memberId, models);
    chatSlot = el('div', { id: 'chat-slot' });
    panelSlot = el('div', { id: 'panel-slot', 'aria-live': 'polite' });
    const modeFieldset = el('fieldset', {},
      el('legend', {}, 'How do you want to ask?'),
      el('label', { class: 'choice', for: 'mode-chat' },
        el('input', { type: 'radio', name: 'mode', id: 'mode-chat', value: 'chat', checked: true, onchange: () => { mode = 'chat'; syncMode(); } }), 'Chat with one'),
      el('label', { class: 'choice', for: 'mode-panel' },
        el('input', { type: 'radio', name: 'mode', id: 'mode-panel', value: 'panel', disabled: ctx.demo, onchange: () => { mode = 'panel'; syncMode(); } }), 'Whole panel'),
      ctx.demo ? el('p', { class: 'help' }, 'Whole panel is for signed-in trips.') : null);
    const out = el('div', {},
      el('h1', { id: 'page-title', tabindex: '-1' }, 'Agents'),
      el('p', { class: 'muted' }, AGENTS_NOTE),
      modeFieldset,
      el('p', { class: 'help' }, "Chat gives advice only. It can't change scores, votes or the charter."),
      el('div', { id: 'mode-chat-area' },
        el('div', { class: 'agent-grid' }, cards.map((c) => cardNode(d, c))), chatSlot),
      ctx.demo ? null : el('div', { id: 'mode-panel-area', hidden: true },
        el('section', { class: 'card', 'aria-labelledby': 'panel-h' },
          el('h2', { id: 'panel-h' }, 'Ask the whole panel'),
          el('p', { class: 'muted' }, 'Ask a question and every agent will answer in turn.'),
          panelForm(d), panelSlot),
        savedPanels(d)));
    return out;
  }

  const view = mountView(root, { load, build, backHref: '#/trips', auto: false });
  return view.dispose;
}
