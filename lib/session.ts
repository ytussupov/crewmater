import { createHmac, timingSafeEqual } from 'node:crypto';
import { cfg } from './config.ts';
import { mutateDoc, rawStore } from './store.ts';

export const same = (a: string, b: string) => { const h = (x: string) => createHmac('sha256', 'cmp').update(x).digest(); return timingSafeEqual(h(a), h(b)); };
const sign = (s: string) => createHmac('sha256', cfg.password).update('shadowcut-session-v3.' + s).digest('hex');
export const DAYS = 30;
/** Person, password version and expiry are all signed. A changed password ends that person's sessions. */
export const newSession = (uid = 'main', v = 0, now = Date.now()) => { const s = `${uid}.${v}.${now + DAYS * 864e5}`; return `${s}.${sign(s)}`; };
export function readSession(value: string, now = Date.now()): { uid: string; v: number } | null {
  const m = /^(main|u[0-9a-f]{10})\.(\d{1,6})\.(\d{13})\.([0-9a-f]{64})$/.exec(value);
  return m && +m[3] > now && same(m[4], sign(`${m[1]}.${m[2]}.${m[3]}`)) ? { uid: m[1], v: +m[2] } : null;
}

/** Counts attempts per address and per account. One person guessing does not lock out the others. */
const WINDOW = 15 * 6e4, ID = 'attempts';
type Tries = Record<string, { from: number; n: number; span: number }>;
const name = (k: string) => createHmac('sha256', cfg.password || 'local').update(k).digest('hex').slice(0, 16); // no raw addresses in the database
export async function tooMany(k: string, limit: number, now = Date.now()) { const t = (await rawStore().getDoc<Tries>(ID))?.data[name(k)]; return !!t && t.n >= limit && now - t.from < t.span; }
export const attempt = (k: string, now = Date.now(), span = WINDOW) => mutateDoc<Tries>(ID, {}, all => {
  const id = name(k), live = Object.fromEntries(Object.entries(all).filter(([, t]) => now - t.from < t.span)), t = live[id];
  return { ...live, [id]: t ? { ...t, n: t.n + 1 } : { from: now, n: 1, span } };
}, rawStore());
/** Vercel sets this header itself, a visitor cannot fake it there. */
export const address = (req: Request) => req.headers.get('x-real-ip') || 'local';
