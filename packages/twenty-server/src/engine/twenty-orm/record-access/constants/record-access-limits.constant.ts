export const RECORD_ACCESS_LIMITS = {
  maxPathLength: 4,
  maxRulesPerRuleSet: 8,
  maxPathStepsPerPolicy: 16,
  // spent once across the whole evaluation tree of a query, referenced
  // objects included
  maxSubqueriesPerEvaluation: 256,
  maxInheritanceDepth: 4,
} as const;
