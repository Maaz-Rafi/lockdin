export const geminiModels = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'] as const;
export const openAIModels = ['gpt-6-luna', 'gpt-6.1-terra'] as const;
export const models = [...geminiModels, ...openAIModels] as const;
export type Model = typeof models[number];
export const tasks = ['study-basic','study-advanced','studio','flashcards','source-guide','study-pack',
  'quiz','quiz-hard','battle','battle-hard','admin-questions','rescue-grading'] as const;
export type Task = typeof tasks[number];
export const features = ['study','quiz','battle','rescue','admin'] as const;
export type Feature = typeof features[number];
export const tiers = ['free','trial','premium','admin'] as const;
export type Rule = {
  scope?: typeof tiers[number]; feature?: Feature; model?: Model;
  window: 'minute'|'hour'|'day'|'month'|'campaign';
  operations?: number; attempts?: number; input?: number; output?: number; usd?: number;
};
export type TaskSetting = {
  model?: Model; fallback?: Model | false; enabled?: boolean; maxOutput?: number; timeoutMs?: number;
  thinking?: 'LOW'|'MEDIUM'|'HIGH'; allowHigherCostFallback?: boolean;
};
export type GatewayConfig = {
  enforce: boolean; pause: boolean; fallback: boolean; disabledModels: Model[];
  tasks: Partial<Record<Task, TaskSetting>>;
  tier: 'free'|'unverified'; fx: number|null; fxAt: string|null;
  maxConcurrent: number; maxInput: number; maxOutput: number; thresholds: number[]; rules: Rule[];
  paidControls?: {
    premiumOrdinary:number; premiumGrades:number; premiumInr:number;
    trialOrdinary:number; trialGrades:number; trialInr:number;
    dailyInr:number; monthlyInr:number; trialGlobalInr:number; grantMonthlyInr:number;
    dailyAttempts:number; lunaRpm:number; terraRpm:number;
  };
};

export const members = <T extends string>(items: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (items as readonly string[]).includes(value);
