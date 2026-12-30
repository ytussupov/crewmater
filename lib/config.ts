import { PLANS } from './plan-list.ts';
import { isOwner, tenant } from './tenant.ts';

const env = (k: string) => process.env[k]?.trim() || '';
const num = (k: string, d: number) => { const n = Number(env(k)); return env(k) && Number.isFinite(n) && n >= 0 ? n : d; };

/** Hook clip models on fal. Prices: fal.ai model pages, checked December 2026. Re-check before raising the budget. */
export const HOOK_MODELS = {
  // Cheapest, but only 16:9 and at least 6 s: the page crops the middle to 9:16.
  ltx2: { id: 'fal-ai/ltx-2/image-to-video/fast', usdPerSec: 0.04, seconds: 6, landscape: true, input: { resolution: '1080p' } },
  // Native vertical, more than twice the price.
  ltx25: { id: 'lightricks/ltx-2.5/image-to-video/fast', usdPerSec: 0.09, seconds: 6, landscape: false, input: { resolution: '720p', aspect_ratio: '9:16' } },
} as const;

/** Models in the free tier of Vercel AI Gateway, checked 24 December 2026: vercel.com/ai-gateway/models?freeTier=true */
export const ALT_MODELS = [
  { id: 'openai/gpt-4.1-mini', in: 0.4 / 1e6, out: 1.6 / 1e6 },
  { id: 'google/gemini-2.5-flash', in: 0.3 / 1e6, out: 2.5 / 1e6 },
];

export const HOST = 'crewmater.vercel.app';
if (process.env.VERCEL_PROJECT_PRODUCTION_URL === 'shadowcut-seven.vercel.app') process.env.VERCEL_PROJECT_PRODUCTION_URL = HOST; // the site has a new name, the old address only forwards

/** Reasons before it answers. Used for the boss's tasks and for customer questions the quick model could not close. Same source, vercel.com/ai-gateway/models/openai/gpt-5.4-mini */
export const SMART_MODEL = { id: env('SMART_MODEL') || 'openai/gpt-5.4-mini', in: num('SMART_PRICE_IN', .75) / 1e6, out: num('SMART_PRICE_OUT', 4.5) / 1e6 };

/** Vercel hands every request a short-lived project token. It is the same for all requests, so background work may use the last one. */
let lastToken = '';
const vercelToken = () => {
  const ctx = (globalThis as Record<symbol, { get?(): { headers?: Record<string, string> } } | undefined>)[Symbol.for('@vercel/request-context')];
  return lastToken = ctx?.get?.()?.headers?.['x-vercel-oidc-token'] || env('VERCEL_OIDC_TOKEN') || lastToken;
};

export const cfg = {
  get password() { return env('APP_PASSWORD'); },
  get cronSecret() { return env('CRON_SECRET'); },
  get onVercel() { return !!env('VERCEL'); },
  get supabaseUrl() { return env('SUPABASE_URL') || env('NEXT_PUBLIC_SUPABASE_URL'); },
  get supabaseKey() { return env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_SECRET_KEY'); }, // the second name comes from the Vercel integration
  // Keys that cost real money work only for the owner. Everyone else gets the free path.
  get anthropicKey() { const k = isOwner() ? env('ANTHROPIC_API_KEY') : ''; return k.startsWith('sk-ant-') ? k : ''; }, // keys of resellers do not work here
  get gatewayToken() { return env('AI_GATEWAY_API_KEY') || (env('VERCEL') ? vercelToken() : ''); },
  get hasAi() { return !!(this.anthropicKey || this.gatewayToken); },
  get llmModel() { return env('LLM_MODEL') || 'claude-haiku-5-5'; },
  get falKey() { return isOwner() ? env('FAL_KEY') : ''; },
  get pexelsKey() { return env('PEXELS_API_KEY'); },
  get elevenKey() { return isOwner() ? env('ELEVENLABS_API_KEY') : ''; },
  get elevenVoice() { return env('ELEVENLABS_VOICE_ID'); },
  get elevenModel() { return env('ELEVENLABS_MODEL') || 'eleven_v3'; },
  get telegramToken() { return env('TELEGRAM_BOT_TOKEN'); },
  get telegramOwner() { return env('TELEGRAM_OWNER_ID'); },
  get webSearch() { return env('WEB_SEARCH') === '1' && !!this.anthropicKey; },
  get timezone() { return env('TIMEZONE') || 'Asia/Almaty'; },
  get agentName() { return env('AGENT_NAME') || 'Crew'; },
  get hook() { return env('HOOK_MODEL') === 'ltx25' ? HOOK_MODELS.ltx25 : HOOK_MODELS.ltx2; },
  get monthly() { return num('MONTHLY_BUDGET_USD', 14); },
  get plan() { return PLANS[tenant().plan ?? 'free']; },
  get perVideo() { return isOwner() ? num('PER_VIDEO_MAX_USD', 0.8) : tenant().plan ? this.plan.dayUsd : num('GUEST_DAY_USD', PLANS.free.dayUsd); },
  get mine() { return isOwner() ? this.monthly : tenant().plan ? this.plan.monthUsd : num('GUEST_MONTHLY_USD', PLANS.free.monthUsd); },
  get maxUsers() { return num('MAX_USERS', 100); },
  /** also read by pages for visitors, where nobody is signed in */
  freeVideos: () => ({ perDay: num('GUEST_VIDEOS_PER_DAY', PLANS.free.videos), kept: num('GUEST_VIDEOS_KEPT', PLANS.free.kept), tasks: PLANS.free.tasks }),
  get guestVideos() { const p = this.plan; return tenant().plan ? { perDay: p.videos, kept: p.kept, tasks: p.tasks } : this.freeVideos(); },
};

export const PRICE = {
  search: 0.01, // Claude web search, per query
  image: 0.003, // FLUX.1 [schnell], per megapixel, rounded up
  ttsPer1k: 0.08, // ElevenLabs API, upper rate per 1,000 characters
  llmIn: 0.1 / 1e6, llmOut: 0.5 / 1e6, // claude-haiku-5-5, prompts up to 100k tokens
};
if (env('LLM_PRICE_IN')) PRICE.llmIn = num('LLM_PRICE_IN', 0.1) / 1e6;
if (env('LLM_PRICE_OUT')) PRICE.llmOut = num('LLM_PRICE_OUT', 0.5) / 1e6;

/** What must be set before the deployed app will run at all. */
export const missingSetup = () => cfg.onVercel
  ? ([['APP_PASSWORD', cfg.password], ['SUPABASE_URL', cfg.supabaseUrl], ['SUPABASE_SERVICE_ROLE_KEY', cfg.supabaseKey]] as const).filter(([, v]) => !v).map(([k]) => k)
  : [];
