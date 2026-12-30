import { z } from 'zod';

export const LANGS = { ru: 'Русский', kk: 'Қазақша', en: 'English' } as const;
export type Lang = keyof typeof LANGS;
export const langSchema = z.enum(['ru', 'kk', 'en']);

export const SHADOWS = ['city', 'walker', 'mountains', 'ocean', 'road', 'forest', 'steppe', 'rain', 'room', 'mind', 'time', 'money', 'phone', 'stairs', 'space', 'chess'] as const;
export const ASSET_TYPES = ['story', 'ai_video_hook', 'static_image_zoom', 'stock_broll', 'text_card'] as const;
/** Types that come from pictures. The first of them is the only paid clip. */
export const PHOTO_TYPES = ['ai_video_hook', 'static_image_zoom', 'stock_broll', 'text_card'] as const;
/** Voices of the narrator: two male, two female. */
export const NARRATORS = ['m', 'm2', 'f', 'f2'] as const;
export type Narrator = (typeof NARRATORS)[number];
export type AssetType = (typeof ASSET_TYPES)[number];

/* ---------- what the LLM must return ---------- */
export const scriptSchema = z.object({
  title: z.string().min(1).max(120),
  hooks: z.array(z.object({ angle: z.string().max(60), text: z.string().min(1).max(160) })).length(3),
  recommended: z.number().int().min(0).max(2),
  lines: z.array(z.string().min(1).max(220)).min(2).max(16),
  stopWords: z.array(z.string().max(40)).max(20),
  titles: z.array(z.string().max(120)).min(1).max(5),
  description: z.string().max(600),
  hashtags: z.array(z.string().max(40)).max(8),
});
export type ScriptOut = z.infer<typeof scriptSchema>;

/* ---------- animated scenes ---------- */
export const PROPS = ['phone', 'wallet', 'suitcase', 'money', 'coin', 'card', 'document', 'passport', 'laptop', 'book', 'clock', 'calendar', 'key', 'house', 'car', 'plane', 'coffee', 'food', 'pill', 'heart', 'brain', 'bulb', 'lock', 'shield', 'chart', 'target', 'gift', 'cart', 'bag', 'camera', 'mic', 'mail', 'bell', 'star', 'fire', 'globe', 'plant', 'bed', 'gavel', 'trophy', 'search', 'warning', 'check', 'cross', 'question', 'ant', 'cat'] as const;
const prop = z.enum(['', ...PROPS]), color = z.enum(['teal', 'red', 'blue', 'yellow', 'grey', 'purple', 'green', 'white']);
export const POSES = ['stand', 'wave', 'walk', 'run', 'think', 'cheer', 'sad', 'shrug', 'point', 'hold'] as const, MOODS = ['happy', 'neutral', 'sad', 'surprised', 'angry'] as const;
export const PLACES = ['none', 'mountains', 'steppe', 'city', 'night', 'street', 'room', 'office', 'airport', 'park', 'forest', 'beach', 'building', 'shop'] as const;
export const KINDS = ['hero', 'object', 'number', 'list', 'phone', 'chat', 'versus', 'title'] as const, BGS = ['rust', 'amber', 'navy', 'plum', 'teal', 'violet', 'orange', 'forest', 'slate'] as const;
export const stageSchema = z.object({
  kind: z.enum(KINDS), bg: z.enum(BGS), place: z.enum(PLACES),
  sign: z.string().max(16), tag: z.string().max(28), title: z.string().max(40), value: z.string().max(18),
  actor: z.enum(['', 'a', 'b', 'c']), pose: z.enum(POSES), mood: z.enum(MOODS), speaks: z.boolean(),
  actor2: z.enum(['', 'a', 'b', 'c']), pose2: z.enum(POSES), mood2: z.enum(MOODS),
  prop, prop2: prop, numbered: z.boolean(),
  items: z.array(z.string().min(1).max(70)).max(4),
  labels: z.array(z.object({ text: z.string().min(1).max(26), tone: z.enum(['good', 'bad', 'key', 'note']), word: z.string().max(30) })).max(2),
});
export type Stage = z.infer<typeof stageSchema>;
export const EMPTY_STAGE: Stage = { kind: 'hero', bg: 'rust', place: 'none', sign: '', tag: '', title: '', value: '', actor: 'a', pose: 'stand', mood: 'neutral', speaks: false, actor2: '', pose2: 'stand', mood2: 'neutral', prop: '', prop2: '', numbered: false, items: [], labels: [] };
export const actorSchema = z.object({ id: z.enum(['a', 'b', 'c']), name: z.string().max(30), skin: z.enum(['light', 'tan', 'brown', 'dark']), hair: z.enum(['short', 'long', 'bun', 'curly', 'bald']), hairColor: z.enum(['black', 'brown', 'blond', 'red', 'grey']), shirt: color, hat: z.enum(['none', 'cap', 'beanie', 'scarf']), hatColor: color, beard: z.boolean(), glasses: z.boolean() });
export type Actor = z.infer<typeof actorSchema>;
export const directorSchema = z.object({ cast: z.array(actorSchema).min(1).max(3), scenes: z.array(stageSchema).min(1).max(17) });
export type DirectorOut = z.infer<typeof directorSchema>;

export const storyboardSchema = z.object({
  scenes: z.array(z.object({
    type: z.enum(PHOTO_TYPES),
    prompt: z.string().max(600),
    stockQuery: z.string().max(80),
    card: z.string().max(80),
    shadow: z.enum(SHADOWS),
  })).min(1).max(17),
});
export type StoryboardOut = z.infer<typeof storyboardSchema>;

/* ---------- stored state ---------- */
export type Word = { w: string; s: number; e: number };
export type Voice = { key: string; seconds: number; words: Word[] };
export type Scene = {
  id: string;
  type: AssetType;
  /** how an animated scene looks */
  stage?: Stage;
  text: string;
  prompt: string;
  stockQuery: string;
  card: string;
  shadow: (typeof SHADOWS)[number];
  seed: number;
  /** estimated until a voice exists, then real */
  start: number;
  seconds: number;
  visual?: { key: string; kind: 'image' | 'video'; src: string; credit?: string };
  hook?: { key: string; src: string };
  voice: { draft?: Voice; final?: Voice };
  clip: { draft?: string; final?: string };
};

export const STATES = ['IDLE', 'RESEARCH_SCRIPT', 'STORYBOARD_JSON', 'DRAFT_PREVIEW', 'FINAL_RENDER', 'READY'] as const;
export type State = (typeof STATES)[number];
export type JobType = 'script' | 'storyboard' | 'draft' | 'rewrite' | 'restage' | 'translate' | 'final';
export type Job = { type: JobType; sceneId?: string; note?: string; attempts: number; lease?: string; leaseUntil?: number };
export type Msg = { id: string; at: number; who: 'agent' | 'user'; text: string };
export type Quote = { usd: number; items: { label: string; usd: number }[]; warnings: string[]; hash: string };

export type Project = {
  id: string;
  channelId: string;
  createdAt: number;
  updatedAt: number;
  state: State;
  status: 'working' | 'waiting' | 'error';
  step: string;
  brief: { topic: string; url?: string; lang: Lang; seconds: number };
  script?: Omit<ScriptOut, 'recommended' | 'lines'> & { chosen: number };
  cast?: Actor[];
  scenes: Scene[];
  log: Msg[];
  job: Job | null;
  approval?: { hash: string; usd: number; at: number };
  out: { draft?: string; final?: string; cover?: string; srt?: string; seconds?: number };
  error?: string;
  sourceId?: string;
  auto?: boolean;
  /** set while the author keeps a public link open */
  share?: string;
};

export type Channel = {
  id: string;
  name: string;
  niche: string;
  tone: string;
  style: string;
  handle: string;
  lang: Lang;
  music: 'tense' | 'calm' | 'drive' | 'none';
  /** animated characters, or pictures with motion */
  look?: 'story' | 'photo';
  narrator?: Narrator;
  voiceId: string;
  stopWords: string[];
  /** what the agent learned from the owner's edits */
  lessons: string[];
  recent: string[];
};

export const briefSchema = z.object({
  channelId: z.string().max(60),
  topic: z.string().trim().max(1500).default(''),
  url: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]).optional(),
  langs: z.array(langSchema).min(1).max(3),
  seconds: z.number().int().min(15).max(60),
}).refine(b => b.topic || b.url, 'Нужна тема или ссылка');

export const channelSchema = z.object({
  name: z.string().trim().min(1).max(60),
  niche: z.string().trim().min(1).max(300),
  tone: z.string().trim().max(200),
  style: z.string().trim().max(300),
  handle: z.string().trim().max(40),
  lang: langSchema,
  music: z.enum(['tense', 'calm', 'drive', 'none']),
  look: z.enum(['story', 'photo']).default('story'),
  narrator: z.enum(NARRATORS).default('m'),
  voiceId: z.string().trim().regex(/^[A-Za-z0-9]*$/).max(60),
  stopWords: z.array(z.string().trim().min(1).max(40)).max(60),
  lessons: z.array(z.string().max(300)).max(30),
});

const sid = z.string().max(40);
export const eventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('PICK_HOOK'), index: z.number().int().min(0).max(2) }),
  z.object({ type: z.literal('EDIT_TEXT'), sceneId: sid, text: z.string().trim().min(1).max(220) }),
  z.object({ type: z.literal('EDIT_VISUAL'), sceneId: sid, assetType: z.enum(ASSET_TYPES), prompt: z.string().trim().max(600) }),
  z.object({ type: z.literal('NEW_VISUAL'), sceneId: sid }),
  z.object({ type: z.literal('REWRITE'), sceneId: sid, note: z.string().trim().max(300) }),
  z.object({ type: z.literal('APPROVE'), hash: z.string().max(80) }),
  z.object({ type: z.literal('REVOICE') }),
  z.object({ type: z.literal('CANCEL') }),
  z.object({ type: z.literal('RETRY') }),
  z.object({ type: z.literal('REOPEN') }),
]);
export type UserEvent = z.infer<typeof eventSchema>;

export const taskSchema = z.object({
  title: z.string().trim().min(1, 'Назовите задачу').max(80),
  instruction: z.string().trim().min(5, 'Опишите, что делать').max(1000),
  days: z.array(z.number().int().min(0).max(6)).min(1, 'Выберите хотя бы один день').max(7),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Укажите время'),
});
export const skillSchema = z.object({
  name: z.string().trim().min(2, 'Назовите навык').max(60),
  text: z.string().trim().min(10, 'Опишите правило подробнее').max(800),
});

export const emailSchema = z.string().trim().toLowerCase().max(120).pipe(z.email('Проверьте почту'));
export const passwordSchema = z.string().min(10, 'Пароль: не меньше 10 знаков').max(200);
