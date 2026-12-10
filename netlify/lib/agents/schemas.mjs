// JSON schemas for in-app agent outputs (docs/plan/v1-contracts.md §7).
// Owner: ai-agent-engineer.
//
// These go to the API as output_config.format = { type: 'json_schema', schema }.
// Per §7.1 they use ONLY: type, properties, required, items, enum, additionalProperties:false.
// Ranges, lengths and item counts are checked in code by validate.mjs.

// Enum values mirror public/js/lib/constants.js (§13). Kept here so this module has no
// dependency on the front-end tree at import time; tests/agents/schemas.test.mjs checks
// they match constants.js when that file exists.
export const TRIP_SHAPES = ['one_base', 'multi_city'];
export const BUDGET_BAND_CODES = ['budget', 'mid_range', 'comfortable', 'splurge'];
export const VIBES = ['relaxed', 'adventure', 'culture', 'food', 'nightlife', 'nature'];
export const HARD_LIMIT_CODES = ['budget', 'non_negotiable', 'dates'];
export const OPTION_LABELS = ['A', 'B', 'C'];

const str = { type: 'string' };
const strList = { type: 'array', items: str };
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

// §7.2 advocate_argue
export const ADVOCATE_ARGUE_SCHEMA = obj({
  priorities: strList,
  dealbreakers: strList,
  argument: str,
});

// §7.3 facilitator_shapes
export const FACILITATOR_SHAPES_SCHEMA = obj({
  shapes: {
    type: 'array',
    items: obj({
      title: str,
      summary: str,
      whoGains: str,
      whoGives: str,
      tripShape: { type: 'string', enum: TRIP_SHAPES },
      window: obj({ startMonth: { type: 'integer' }, endMonth: { type: 'integer' } }),
      lengthDays: obj({ min: { type: 'integer' }, max: { type: 'integer' } }),
      budgetBand: { type: 'string', enum: BUDGET_BAND_CODES },
      vibes: { type: 'array', items: { type: 'string', enum: VIBES } },
    }),
  },
});

// §7.4 advocate_score. `labels` narrows the option enum to the remaining options.
export function advocateScoreSchema(labels = OPTION_LABELS) {
  const enumLabels = labels.length ? [...labels] : [...OPTION_LABELS];
  return obj({
    scores: {
      type: 'array',
      items: obj({
        option: { type: 'string', enum: enumLabels },
        score: { type: 'integer' },
        reasons: strList,
        hardLimitViolations: { type: 'array', items: { type: 'string', enum: HARD_LIMIT_CODES } },
      }),
    },
  });
}
export const ADVOCATE_SCORE_SCHEMA = advocateScoreSchema();

// §7.4 facilitator_table. `handles` narrows the traveler enum to the computed compromisers.
// An empty enum is not valid JSON Schema, so with no compromisers the field is a plain
// string and validate.mjs enforces that the list is empty.
export function facilitatorTableSchema(handles = []) {
  const traveler = handles.length ? { type: 'string', enum: [...handles] } : str;
  return obj({
    recommendationText: str,
    compromises: { type: 'array', items: obj({ traveler, onWhat: str }) },
  });
}
export const FACILITATOR_TABLE_SCHEMA = facilitatorTableSchema();

// §7.5 researcher_why
export const RESEARCHER_WHY_SCHEMA = obj({
  items: { type: 'array', items: obj({ decision: str, why: str }) },
});

// §7.6 chat, panel_reply, panel_summary, demo chat
export const CHAT_REPLY_SCHEMA = obj({ reply: str });

// Keywords the API's structured outputs accept in our schemas (§7.1). Used by tests.
export const ALLOWED_SCHEMA_KEYWORDS = new Set([
  'type', 'properties', 'required', 'items', 'enum', 'additionalProperties',
]);
