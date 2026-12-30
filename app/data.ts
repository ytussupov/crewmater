import type { ChatMsg } from '@/lib/chat';
import type { Skill } from '@/lib/skills';
import type { Task } from '@/lib/tasks';
import type { Office } from './api/state/route';
import type { Trend } from '@/lib/trends';
import type { AssetType, Channel, Lang, Project, Quote, State } from '@/lib/types';

export type Full = Project & { urls: { draft?: string; final?: string; cover?: string; srt?: string; dlFinal?: string; dlCover?: string; thumbs: (string | null)[] }; spent: number; quote: Quote | null; link: { url: string; views: number } | null };
export type Card = { id: string; title: string; state: State; status: string; step: string; error?: string; key?: string; video?: string; quote: Quote | null };
export type Item = { id: string; at: number; seconds?: number; thumb: { key: string; url: string } | null; title: string; state: State; status: string; lang: Lang; auto: boolean };
export type Keys = Record<'llm' | 'fal' | 'eleven' | 'pexels' | 'cron', boolean>;
export type Data = {
  chat: { name: string; msgs: ChatMsg[]; busy: boolean; step: string; sent: string[] }; tasks: Task[]; cards: Card[]; channels: Channel[]; project: Full | null; projects: Item[]; timezone: string;
  me: { owner: boolean; email: string; limits: { perDay: number; kept: number; tasks: number } | null };
  office: Office; plan: string; trends: Trend[]; telegram: { bot: boolean; linked: boolean }; budget: { month: number; monthly: number; perVideo: number }; keys: Keys; skills: Skill[] | null; usage: { at: number; label: string; usd: number; where: string }[] | null;
};
/** Runs a request, refreshes the screen, shows an error if there is one. True when it worked. */
export type Act = (f: () => Promise<unknown>, done?: string) => Promise<boolean>;

export const LANG: Record<Lang, string> = { ru: 'Русский', kk: 'Қазақша', en: 'English' };
export const TYPE: Record<AssetType, string> = { story: 'Анимация', ai_video_hook: 'AI-клип', static_image_zoom: 'Кадр с движением', stock_broll: 'Сток-видео', text_card: 'Крупный текст' };
export const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'], WEEK = [1, 2, 3, 4, 5, 6, 0];
export const usd = (n: number) => '$' + n.toFixed(n > 0 && n < .1 ? 3 : 2);
export const days = (d: number[]) => d.length === 7 ? 'каждый день' : d.length === 5 && !d.includes(0) && !d.includes(6) ? 'по будням' : WEEK.filter(x => d.includes(x)).map(x => WD[x]).join(', ');
export const waits = (x: { state: State; status: string }) => x.status === 'error' || (x.state === 'DRAFT_PREVIEW' && x.status === 'waiting');
export const statusOf = (x: { state: State; status: string }) => x.status === 'error' ? 'Нужна помощь' : x.status === 'working' ? 'В работе' : x.state === 'READY' ? 'Готово' : 'Ждёт вас';

export async function send(url: string, body: unknown, method = 'POST') {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, ...(method === 'DELETE' ? {} : { body: JSON.stringify(body) }) }).catch(() => { throw new Error('Нет связи с сервером'); });
  if (r.status === 401) location.reload();
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? 'Ошибка сервера'); return j;
}
