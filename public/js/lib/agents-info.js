// Agent card data (UX spec section 11). No DOM. Text is fixed copy.

import { AGENT_MODELS } from './constants.js';

export const AGENTS_NOTE = 'AI agents can make mistakes. People decide.';

const GROUP_AGENTS = [
  {
    key: 'facilitator',
    name: 'Maya, the Facilitator',
    role: 'Your warm host. Sums up where the group landed, names the trade-offs and who compromises.',
    sees: "Everyone's shared answers and agent results. She never reveals anyone's budget ceiling.",
  },
  {
    key: 'researcher',
    name: 'Nell, the Researcher',
    role: 'Sets the order and deadlines for bookings and explains why.',
    sees: 'The charter, trip dates and typical booking windows.',
  },
  {
    key: 'logistics',
    name: 'Otto, Logistics',
    role: 'Spots tight connections, long transfers and awkward check-in times, and suggests simple fixes.',
    sees: 'The charter, places, dates, the decision queue and approved options. Never anyone\'s budget ceiling.',
  },
  {
    key: 'devils_advocate',
    name: "Quinn, the Devil's Advocate",
    role: 'A friendly skeptic who asks "What could go wrong?" about big decisions. Raises risks, never vetoes.',
    sees: "The charter, the current options, published scores and the recommendation. Never anyone's budget ceiling.",
  },
  {
    key: 'weather_scout',
    name: 'Skye, the Weather Scout',
    role: 'Describes the usual weather for your dates: typical for these dates, not a forecast.',
    sees: 'Place and dates only.',
  },
  {
    key: 'budget_keeper',
    name: 'Penny, the Budget Keeper',
    role: 'Converts prices to US dollars and shows both, with the rate date. Never discusses anyone\'s budget.',
    sees: 'Prices and the daily reference rate.',
  },
];

function modelOf(models, kind) {
  return (models && models[kind]) || AGENT_MODELS[kind] || '';
}

/**
 * Cards for the Agents page.
 * members: active trip members [{ id, display_name }]; myMemberId may be null (demo visitors).
 * models: per-agent model map from /api/config (fallback AGENT_MODELS), keyed by agent kind.
 * Order: your advocate, other travelers' advocates, then the six group agents.
 */
export function agentCards(members = [], myMemberId = null, models = AGENT_MODELS) {
  const cards = [];
  const advocateModel = modelOf(models, 'advocate');
  const mine = members.find((m) => m.id === myMemberId);
  if (mine) {
    cards.push({
      key: `advocate:${mine.id}`,
      kind: 'advocate',
      name: 'Remy, your advocate',
      role: 'Speaks up for you, holds firm on your dealbreakers and is gracious about trade-offs.',
      sees: 'Your answers and your private budget ceiling. Other travelers never see it.',
      model: advocateModel,
      own: true,
    });
  }
  for (const m of members) {
    if (m.id === myMemberId) continue;
    cards.push({
      key: `advocate:${m.id}`,
      kind: 'advocate',
      name: `Remy, ${m.display_name}'s advocate`,
      role: `Speaks up for ${m.display_name}'s must-dos.`,
      sees: `${m.display_name}'s shared answers. He never shows anyone's budget ceiling.`,
      model: advocateModel,
      own: false,
    });
  }
  for (const a of GROUP_AGENTS) cards.push({ ...a, kind: a.key, model: modelOf(models, a.key), own: false });
  return cards;
}

/** One row per agent kind for the Resources page: [{ kind, label, model }]. Advocates are one row. */
export function modelRows(models = AGENT_MODELS) {
  const rows = [
    ['facilitator', 'Maya, the Facilitator'],
    ['advocate', 'Remy, the advocates'],
    ...GROUP_AGENTS.filter((a) => a.key !== 'facilitator').map((a) => [a.key, a.name]),
  ];
  return rows.map(([kind, label]) => ({ kind, label, model: modelOf(models, kind) })).filter((r) => r.model);
}

export function chatPrivacyNote(card) {
  if (card.own) return 'This chat is private to you.';
  return `This chat is private to you. ${card.name} won't share anyone's budget ceiling.`;
}
