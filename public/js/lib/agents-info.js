// Agent card data (UX spec section 11). No DOM. Text is fixed copy.

export const AGENTS_NOTE = 'AI agents can make mistakes. People decide.';

const GROUP_AGENTS = [
  {
    key: 'facilitator',
    name: 'Facilitator',
    role: 'Proposes trip shapes, builds score tables, names who compromises.',
    sees: "Everyone's shared answers and agent results. It never reveals anyone's budget ceiling.",
  },
  {
    key: 'researcher',
    name: 'Researcher',
    role: 'Sets the order and deadlines for bookings and explains why.',
    sees: 'The charter, trip dates and typical booking windows.',
  },
  {
    key: 'weather_scout',
    name: 'Weather Scout',
    role: 'Describes the usual weather for your dates. Not a forecast.',
    sees: 'Place and dates only.',
  },
  {
    key: 'budget_keeper',
    name: 'Budget Keeper',
    role: 'Converts prices to US dollars and shows both.',
    sees: 'Prices and the daily reference rate.',
  },
];

/**
 * Cards for the Agents page.
 * members: active trip members [{ id, display_name }]; myMemberId may be null (demo visitors).
 * Order: your advocate, other travelers' advocates, then the four group agents.
 */
export function agentCards(members = [], myMemberId = null, model = '') {
  const cards = [];
  const mine = members.find((m) => m.id === myMemberId);
  if (mine) {
    cards.push({
      key: `advocate:${mine.id}`,
      name: 'Your advocate',
      role: 'Argues for you.',
      sees: 'Your answers and your private budget ceiling. Other travelers never see it.',
      model,
      own: true,
    });
  }
  for (const m of members) {
    if (m.id === myMemberId) continue;
    cards.push({
      key: `advocate:${m.id}`,
      name: `${m.display_name}'s advocate`,
      role: `Argues for ${m.display_name}.`,
      sees: `${m.display_name}'s shared answers. It never shows anyone's budget ceiling.`,
      model,
      own: false,
    });
  }
  for (const a of GROUP_AGENTS) cards.push({ ...a, model, own: false });
  return cards;
}

export function chatPrivacyNote(card) {
  if (card.own) return 'This chat is private to you.';
  return `This chat is private to you. ${card.name} won't share anyone's budget ceiling.`;
}
