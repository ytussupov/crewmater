/** Prices and limits in one place. monthUsd is the most a customer can cost us, so a plan can never lose money on AI. */
export type PlanId = 'start' | 'pro';
export type Plan = { name: string; kzt: number; replies: number; videos: number; kept: number; tasks: number; papers: number; dayUsd: number; monthUsd: number };
export const PLANS: Record<'free' | PlanId, Plan> = {
  free: { name: 'Проба', kzt: 0, replies: 30, videos: 3, kept: 5, tasks: 2, papers: 10, dayUsd: .12, monthUsd: .4 },
  start: { name: 'Старт', kzt: 9_900, replies: 1000, videos: 5, kept: 30, tasks: 10, papers: 200, dayUsd: 1, monthUsd: 5 },
  pro: { name: 'Бизнес', kzt: 24_900, replies: 4000, videos: 12, kept: 100, tasks: 30, papers: 1000, dayUsd: 3, monthUsd: 14 },
};
export const PLAN_DAYS = 30;
