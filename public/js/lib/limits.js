// Shared limits. Source of truth: docs/plan/v1-contracts.md section 13.
export const LIMITS = {
  maxTravelers: 10,
  displayName: 40,
  tripName: 80,
  chatMessage: 1000,
  demoMessage: 300,
  chatPerHour: 30,
  agentCallsPerDay: 200,
  optionsPerRound: 3,
  minOptionsToCompare: 2,
  vetoReasonMin: 10,
  vetoReasonMax: 300,
  weatherMaxDays: 14,
  bodyBytes: 16384
};
