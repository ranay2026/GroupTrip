// Shared constants. Used by the browser and by Netlify Functions. Pure: no DOM, no globals.
// Source of truth: docs/plan/v1-contracts.md section 13.

export const MODEL_ID = 'claude-opus-5-5';
export const DEMO_TRIP_ID = '00000000-0000-4000-8000-000000000001';
export const REPO_URL = 'https://github.com/ranay2026/GroupTrip';

export const BUDGET_BANDS = [ // USD per person, whole trip
  { code: 'budget', label: 'Budget', min: 0, max: 1000 },
  { code: 'mid_range', label: 'Mid-range', min: 1000, max: 2500 },
  { code: 'comfortable', label: 'Comfortable', min: 2500, max: 5000 },
  { code: 'splurge', label: 'Splurge', min: 5000, max: null }
];
export const BUDGET_BAND_CODES = BUDGET_BANDS.map((b) => b.code);

export const VIBES = ['relaxed', 'adventure', 'culture', 'food', 'nightlife', 'nature'];
export const TRIP_SHAPES = ['one_base', 'multi_city'];

export const DECISION_TYPES = ['limited_inventory_stay', 'vacation_rental', 'hotel', 'international_flight',
  'domestic_flight', 'timed_tickets', 'rental_car', 'other'];

// Days before trip start. 'other' = 14 is an architect default (PM to confirm).
export const LEAD_DAYS = { limited_inventory_stay: 395, vacation_rental: 180, international_flight: 120,
  domestic_flight: 60, hotel: 60, timed_tickets: 45, rental_car: 30, other: 14 };

// Ties: earlier decide_by, then the order of DECISION_TYPES.
export const PRIORITY_RANK = { limited_inventory_stay: 1, vacation_rental: 2, hotel: 2, international_flight: 3,
  domestic_flight: 4, timed_tickets: 5, rental_car: 6, other: 7 };

export const VOTING_BUFFER_DAYS = 7;
export const URGENT_VOTING_HOURS = 48;

// Generic, never varies with any ceiling value.
export const FILTER_REASONS = { over_budget: "Over at least one traveler's budget",
  non_negotiable: 'Conflicts with a non-negotiable', dates: 'Conflicts with the trip dates' };
// Fixed order used whenever reason codes are stored or shown.
export const FILTER_REASON_ORDER = ['over_budget', 'non_negotiable', 'dates'];

export const CHARTER_STATUSES = ['preferences', 'voting', 'voting_closed', 'locked'];
export const DECISION_STATUSES = ['queued', 'collecting', 'comparing', 'voting', 'organizer_call', 'approved', 'skipped'];
export const ACTIVE_DECISION_STATUSES = ['collecting', 'comparing', 'voting', 'organizer_call'];
export const CLOSED_DECISION_STATUSES = ['approved', 'skipped'];
export const PRICE_BASES = ['per_person', 'group_total'];
export const OPTION_LABELS = ['A', 'B', 'C'];
