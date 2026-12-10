// Per-task settings for every in-app agent call (docs/plan/v1-contracts.md §7.1 table,
// docs/plan/trip-panel-spec.md §3). Owner: ai-agent-engineer. This is the ONE place to tune
// effort and max_tokens.
//
// Model: one per agent kind, modelFor(kind) from public/js/lib/constants.js (AGENT_MODELS):
// Sonnet 5.5 for facilitator, advocate, researcher, logistics, devil's advocate; Haiku 5.5 for
// budget keeper and weather scout. No Opus inside the app. claude.mjs rejects any other model.
// Thinking: omitted, so it runs adaptive. Never send budget_tokens, thinking 'disabled' or
// temperature (Sonnet 5.5 and Haiku 5.5 reject them or non-default values).
// Effort is always explicit, because the defaults differ (Sonnet 5.5 'high', Haiku 5.5 'medium').
// max_tokens includes any adaptive thinking; at 'low' effort these leave room for it. If real
// latency nears Netlify's 60 s limit, lower effort here first (§14.7).

import { SHARED_RULES, DEMO_NOTE } from '../../../prompts/shared-rules.mjs';
import {
  ADVOCATE_ARGUE, ADVOCATE_SCORE, ADVOCATE_CHAT_OWN, ADVOCATE_CHAT_OTHER, ADVOCATE_PANEL,
} from '../../../prompts/advocate.mjs';
import {
  FACILITATOR_SHAPES, FACILITATOR_TABLE, FACILITATOR_CHAT, FACILITATOR_PANEL_SUMMARY,
} from '../../../prompts/facilitator.mjs';
import { RESEARCHER_WHY, RESEARCHER_CHAT, RESEARCHER_PANEL } from '../../../prompts/researcher.mjs';
import { WEATHER_SCOUT_CHAT } from '../../../prompts/weather-scout.mjs';
import { BUDGET_KEEPER_CHAT } from '../../../prompts/budget-keeper.mjs';
import { LOGISTICS_CHAT, LOGISTICS_PANEL } from '../../../prompts/logistics.mjs';
import { DEVILS_ADVOCATE_CHAT, DEVILS_ADVOCATE_PANEL } from '../../../prompts/devils-advocate.mjs';
import { modelFor } from '../../../public/js/lib/constants.js';
import {
  ADVOCATE_ARGUE_SCHEMA, FACILITATOR_SHAPES_SCHEMA, advocateScoreSchema, facilitatorTableSchema,
  RESEARCHER_WHY_SCHEMA, CHAT_REPLY_SCHEMA,
} from './schemas.mjs';
import { VALIDATORS } from './validate.mjs';

/**
 * ceilings: 'own'   = the own advocate's exact ceiling may be passed (output private to that traveler);
 *           'facts' = group-visible output: no ceiling number, only code-computed budget facts
 *                     from ceilings.mjs (the builder throws if a ceiling is passed, N8);
 *           'none'  = nothing derived from any ceiling enters the prompt (the builder throws if one is passed).
 */
export const TASKS = Object.freeze({
  advocate_argue:     { agent: 'advocate',    effort: 'low',    maxTokens: 3000, ceilings: 'facts', validator: 'advocateArgue' },
  facilitator_shapes: { agent: 'facilitator', effort: 'medium', maxTokens: 5000, ceilings: 'none', validator: 'facilitatorShapes' },
  advocate_score:     { agent: 'advocate',    effort: 'low',    maxTokens: 3000, ceilings: 'facts', validator: 'advocateScore' },
  facilitator_table:  { agent: 'facilitator', effort: 'medium', maxTokens: 4000, ceilings: 'none', validator: 'facilitatorTable' },
  researcher_why:     { agent: 'researcher',  effort: 'low',    maxTokens: 2500, ceilings: 'none', validator: 'researcherWhy' },
  chat_own_advocate:  { agent: 'advocate',    effort: 'low',    maxTokens: 2000, ceilings: 'own',  validator: 'chatReply' },
  chat:               { agent: 'per_key',     effort: 'low',    maxTokens: 2000, ceilings: 'none', validator: 'chatReply' },
  panel_reply:        { agent: 'per_key',     effort: 'low',    maxTokens: 1500, ceilings: 'none', validator: 'chatReply' },
  panel_summary:      { agent: 'facilitator', effort: 'low',    maxTokens: 2000, ceilings: 'none', validator: 'chatReply' },
  demo_chat:          { agent: 'per_key',     effort: 'low',    maxTokens: 1000, ceilings: 'none', validator: 'chatReply' },
});

export const AGENT_KINDS = Object.freeze(['advocate', 'facilitator', 'researcher', 'weather_scout', 'budget_keeper', 'logistics', 'devils_advocate']);

/** Parse an agentKey ('advocate:<memberId>' | 'facilitator' | ...). Returns null if invalid. */
export function parseAgentKey(agentKey) {
  if (typeof agentKey !== 'string') return null;
  if (agentKey.startsWith('advocate:')) {
    const memberId = agentKey.slice('advocate:'.length);
    return memberId ? { kind: 'advocate', memberId } : null;
  }
  return AGENT_KINDS.includes(agentKey) && agentKey !== 'advocate' ? { kind: agentKey } : null;
}

/**
 * Which task settings a chat message uses. Only a one-to-one chat with your OWN advocate
 * is 'chat_own_advocate' (the only chat that may see a ceiling, AC-AG-6).
 */
export function resolveChatTask({ agentKey, viewerMemberId }) {
  const a = parseAgentKey(agentKey);
  if (!a) throw new Error('invalid agentKey');
  return a.kind === 'advocate' && a.memberId === viewerMemberId ? 'chat_own_advocate' : 'chat';
}

const CHAT_PROMPTS = {
  advocate: ADVOCATE_CHAT_OTHER,
  facilitator: FACILITATOR_CHAT,
  researcher: RESEARCHER_CHAT,
  weather_scout: WEATHER_SCOUT_CHAT,
  budget_keeper: BUDGET_KEEPER_CHAT,
  logistics: LOGISTICS_CHAT,
  devils_advocate: DEVILS_ADVOCATE_CHAT,
};
// Agents that answer in "whole panel" mode. The order is the backend's (advocates, researcher,
// logistics, devils_advocate, then the facilitator summary via panel_summary).
const PANEL_PROMPTS = {
  advocate: ADVOCATE_PANEL,
  researcher: RESEARCHER_PANEL,
  logistics: LOGISTICS_PANEL,
  devils_advocate: DEVILS_ADVOCATE_PANEL,
};
export const PANEL_KINDS = Object.freeze(Object.keys(PANEL_PROMPTS));

function rolePrompt(task, agentKind) {
  switch (task) {
    case 'advocate_argue': return ADVOCATE_ARGUE;
    case 'advocate_score': return ADVOCATE_SCORE;
    case 'facilitator_shapes': return FACILITATOR_SHAPES;
    case 'facilitator_table': return FACILITATOR_TABLE;
    case 'researcher_why': return RESEARCHER_WHY;
    case 'chat_own_advocate': return ADVOCATE_CHAT_OWN;
    case 'panel_summary': return FACILITATOR_PANEL_SUMMARY;
    case 'chat':
    case 'demo_chat':
      if (!CHAT_PROMPTS[agentKind]) throw new Error(`no chat prompt for ${agentKind}`);
      return task === 'demo_chat' ? `${CHAT_PROMPTS[agentKind]}\n\n${DEMO_NOTE}` : CHAT_PROMPTS[agentKind];
    case 'panel_reply':
      if (!PANEL_PROMPTS[agentKind]) throw new Error(`no panel prompt for ${agentKind}`);
      return PANEL_PROMPTS[agentKind];
    default: throw new Error(`unknown task ${task}`);
  }
}

/** The agent kind a task runs as: fixed for most tasks, from the agent key for per_key tasks. */
export function agentKindFor(task, agentKind) {
  const t = TASKS[task];
  if (!t) throw new Error(`unknown task ${task}`);
  if (t.agent !== 'per_key') return t.agent;
  if (!AGENT_KINDS.includes(agentKind)) throw new Error(`agentKind required for ${task}`);
  return agentKind;
}

/** The full system prompt: role-specific text, then the shared rules (stable, cache-friendly). */
export function systemPromptFor(task, agentKind) {
  return `${rolePrompt(task, agentKind)}\n\n${SHARED_RULES}`;
}

/**
 * Schema for output_config.format.
 * opts.labels (advocate_score) and opts.compromiserHandles (facilitator_table) narrow enums.
 */
export function schemaFor(task, opts = {}) {
  switch (TASKS[task]?.validator) {
    case 'advocateArgue': return ADVOCATE_ARGUE_SCHEMA;
    case 'facilitatorShapes': return FACILITATOR_SHAPES_SCHEMA;
    case 'advocateScore': return advocateScoreSchema(opts.labels);
    case 'facilitatorTable': return facilitatorTableSchema(opts.compromiserHandles);
    case 'researcherWhy': return RESEARCHER_WHY_SCHEMA;
    case 'chatReply': return CHAT_REPLY_SCHEMA;
    default: throw new Error(`unknown task ${task}`);
  }
}

/**
 * Validate a parsed model output for a task (ranges, counts, coverage).
 * opts: { labels } for advocate_score, { compromiserHandles } for facilitator_table,
 *       { refs, allowedDates } for researcher_why. Returns { ok, value } or { ok:false, errors }.
 */
export function validateTaskOutput(task, value, opts = {}) {
  const t = TASKS[task];
  if (!t) return { ok: false, errors: [`unknown task ${task}`] };
  return VALIDATORS[t.validator](value, opts);
}

/**
 * Everything claude.mjs's callClaudeJson(deps, {model, system, user, schema, effort, maxTokens, validate}) needs.
 * @param {string} task a key of TASKS
 * @param {{ agentKind?: string, user: string, schemaOpts?: object }} p
 *   agentKind is required for per_key tasks (use parseAgentKey(agentKey).kind).
 */
export function prepareCall(task, { agentKind, user, schemaOpts = {} }) {
  const t = TASKS[task];
  if (!t) throw new Error(`unknown task ${task}`);
  const kind = agentKindFor(task, agentKind);
  if (typeof user !== 'string' || !user) throw new Error('user content required');
  return {
    task,
    model: modelFor(kind),
    system: systemPromptFor(task, kind),
    user,
    schema: schemaFor(task, schemaOpts),
    effort: t.effort,
    maxTokens: t.maxTokens,
  };
}
