/** Numbers an investor asks about, counted from what really happened. No visitor tracking: only signed-in work and link counters. */
import { mutateDoc, rawStore } from './store.ts';
import { tenant } from './tenant.ts';

export type Act = Record<string, { days: number[]; videos: number; finals: number }>;
const ID = 'activity', DAY = 864e5, day = (t: number) => Math.floor(t / DAY);
export const activity = async () => (await rawStore().getDoc<Act>(ID))?.data ?? {};
export async function mark(what: 'day' | 'videos' | 'finals', now = Date.now()) {
  const { uid } = tenant(), d = day(now); if (what === 'day' && (await activity())[uid]?.days.at(-1) === d) return;
  await mutateDoc<Act>(ID, {}, a => { const u = a[uid] ?? { days: [], videos: 0, finals: 0 }; return { ...a, [uid]: { ...u, days: u.days.at(-1) === d ? u.days : [...u.days, d].slice(-120), ...(what === 'day' ? {} : { [what]: u[what] + 1 }) } }; }, rawStore()).catch(e => console.error('activity', (e as Error).message)); // statistics must never break the work
}
export const forget = (uid: string) => mutateDoc<Act>(ID, {}, ({ [uid]: _, ...a }) => a, rawStore());

export function measure(users: { id: string; at: number; from?: string }[], act: Act, shares: { views: number }[], now = Date.now()) {
  const wk = 7 * DAY, a = (id: string) => act[id] ?? { days: [], videos: 0, finals: 0 }, pct = (n: number, of: number) => of ? Math.round(n / of * 100) : null;
  const old = users.filter(u => u.at < now - 14 * DAY), back = old.filter(u => a(u.id).days.some(d => d >= day(u.at) + 7 && d < day(u.at) + 14)), active = users.filter(u => a(u.id).days.some(d => d > day(now) - 7)), came = users.filter(u => u.from), views = shares.reduce((s, x) => s + x.views, 0);
  return { users: users.length, week: users.filter(u => u.at > now - wk).length, prevWeek: users.filter(u => u.at <= now - wk && u.at > now - 2 * wk).length, active: active.length, activated: pct(users.filter(u => a(u.id).videos > 0).length, users.length), finished: pct(users.filter(u => a(u.id).finals > 0).length, users.length), back: pct(back.length, old.length), backOf: old.length, finals: users.reduce((s, u) => s + a(u.id).finals, 0), shares: shares.length, views, fromLinks: came.length };
}
export type Growth = ReturnType<typeof measure>;
