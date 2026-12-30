/** Which bot the site uses, and whose Telegram belongs to which account. */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { cfg } from './config.ts';
import { mutateDoc, rawStore } from './store.ts';
import { OWNER, tenant, type Tenant } from './tenant.ts';
import { asTenant, findUser } from './users.ts';

export type Bot = { token: string; username: string };
type Saved = { box: string; username: string }; // an empty box = no bot
type Links = { chats: Record<string, string>; codes: Record<string, { uid: string; until: number }> };
const BOT = 'telegram-bot', LINKS = 'telegram-links', NONE: Links = { chats: {}, codes: {} }, CODE_MS = 15 * 6e4;

/** The token is stored encrypted: a copy of the database alone does not open the bot. */
const key = () => createHmac('sha256', cfg.supabaseKey || cfg.password || 'local').update('shadowcut-telegram-token-v1').digest();
export const seal = (s: string) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv), d = Buffer.concat([c.update(s, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64'); };
export const unseal = (s: string) => { try { const b = Buffer.from(s, 'base64'), d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); } catch { return ''; } };

export async function getBot(): Promise<Bot | null> {
  const d = (await rawStore().getDoc<Saved>(BOT))?.data;
  if (d?.box) { const token = unseal(d.box); if (token) return { token, username: d.username }; }
  return cfg.telegramToken ? { token: cfg.telegramToken, username: '' } : null;
}
export const saveBot = (b: Bot | null) => mutateDoc<Saved>(BOT, { box: '', username: '' }, () => b ? { box: seal(b.token), username: b.username } : { box: '', username: '' }, rawStore());
/** Telegram repeats this value in a header, which proves that a webhook call is really from Telegram. */
export const webhookSecret = (token: string) => createHmac('sha256', token).update('shadowcut-webhook-v1').digest('hex');

const links = async () => (await rawStore().getDoc<Links>(LINKS))?.data ?? NONE;
const change = (f: (l: Links) => Links) => mutateDoc<Links>(LINKS, NONE, f, rawStore());
const hash = (c: string) => createHash('sha256').update(c).digest('hex');
const without = (chats: Record<string, string>, uid: string) => Object.fromEntries(Object.entries(chats).filter(([, u]) => u !== uid));

/** The Telegram chat of the current person, or '' when there is none. */
export async function chatId(): Promise<string> { const t = tenant(); return Object.entries((await links()).chats).find(([, u]) => u === t.uid)?.[0] ?? (t.owner ? cfg.telegramOwner : ''); }
const person = async (uid: string): Promise<Tenant | null> => { if (uid === OWNER.uid) return OWNER; const u = await findUser(uid); return u && !u.blocked ? asTenant(u) : null; };
export async function whoIs(chat: string): Promise<Tenant | null> { const uid = (await links()).chats[chat] ?? (chat === cfg.telegramOwner ? OWNER.uid : ''); return uid ? person(uid) : null; }

/** A one-time code for the link in "Подключить мой Telegram". Only its hash is stored. */
export async function newCode(now = Date.now()) { const c = randomBytes(18).toString('base64url'), { uid } = tenant(); await change(l => ({ ...l, codes: { ...Object.fromEntries(Object.entries(l.codes).filter(([, x]) => x.until > now && x.uid !== uid)), [hash(c)]: { uid, until: now + CODE_MS } } })); return c; }
export async function readCode(code: string, now = Date.now()) { const x = (await links()).codes[hash(code)]; return x && x.until > now ? person(x.uid) : null; }
export async function useCode(code: string, chat: string, now = Date.now()): Promise<Tenant | null> {
  const t = await readCode(code, now); if (!t) return null; let used = false;
  await change(l => { const x = l.codes[hash(code)]; used = !!x && x.until > now; if (!used) return l; const { [hash(code)]: _, ...codes } = l.codes; return { codes, chats: { ...without(l.chats, x.uid), [chat]: x.uid } }; });
  return used ? t : null;
}
export const unlink = (uid: string) => change(l => ({ chats: without(l.chats, uid), codes: Object.fromEntries(Object.entries(l.codes).filter(([, x]) => x.uid !== uid)) }));
