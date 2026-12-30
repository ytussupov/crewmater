/** WhatsApp, Discord and Teams as doors to the same desk. Each file section: check the keys, set the webhook, prove that a call is real, send. */
import { createHmac, createPublicKey, verify, type JsonWebKey } from 'node:crypto';
import { z } from 'zod';
import { seal, unseal } from './bot.ts';
import { cfg } from './config.ts';
import { Rejected } from './machine.ts';
import { same } from './session.ts';
import { mutateDoc, store } from './store.ts';

export const CHANNELS = ['whatsapp', 'discord', 'teams'] as const;
export type Channel = typeof CHANNELS[number];
export const isChannel = (s: string): s is Channel => (CHANNELS as readonly string[]).includes(s);
const id = (what: string) => z.string().trim().regex(/^\d{5,25}$/, `${what}: здесь должны быть только цифры`), guid = (what: string) => z.string().trim().regex(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, `${what} выглядит как 12345678-1234-…`), secret = (what: string) => z.string().trim().min(8, `${what}: слишком коротко`).max(1000).regex(/^[\x21-\x7e]+$/, `${what}: лишние символы`);
export const KEYS = {
  whatsapp: z.object({ phoneId: id('ID номера'), wabaId: id('ID аккаунта WhatsApp Business'), token: secret('Токен'), appSecret: secret('Секрет приложения') }),
  discord: z.object({ token: secret('Токен') }),
  teams: z.object({ appId: guid('ID приложения'), tenantId: guid('ID организации'), secret: secret('Секрет') }),
};
type WhatsApp = z.infer<typeof KEYS.whatsapp> & { appId?: string };
type Discord = z.infer<typeof KEYS.discord> & { appId: string; verifyKey: string };
type Teams = z.infer<typeof KEYS.teams>;
type Keys = { whatsapp: WhatsApp; discord: Discord; teams: Teams };
export type Connected = { label: string; link?: string };
type Box = { box: string } & Connected;
/** One message from outside, the same shape for every channel. `to` is where an answer goes, `who` is who asked. */
export type Inbound = { id: string; who: string; to: string; text: string; phone?: string };

/* ---------- keys, sealed like the Telegram token ---------- */
const doc = (c: Channel) => 'desk-ch-' + c, EMPTY: Box = { box: '', label: '' };
export async function keysOf<C extends Channel>(c: C): Promise<Keys[C] | null> { const b = (await store().getDoc<Box>(doc(c)))?.data.box, s = b ? unseal(b) : ''; return s ? JSON.parse(s) : null; }
const save = <C extends Channel>(c: C, k: Keys[C], x: Connected) => mutateDoc<Box>(doc(c), EMPTY, () => ({ box: seal(JSON.stringify(k)), ...x }));
export async function connected() { const out: Partial<Record<Channel, Connected>> = {}; for (const c of CHANNELS) { const d = (await store().getDoc<Box>(doc(c)))?.data; if (d?.box) out[c] = { label: d.label, ...(d.link ? { link: d.link } : {}) }; } return out; }

/** A key never gets into an address or an error text. */
async function ask<T = Record<string, unknown>>(name: string, url: string, init: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20_000) }).catch(() => { throw new Error(`${name} не отвечает. Попробуйте позже`); }), j = await r.json().catch(() => ({})) as T & { error?: { message?: string } | string; message?: string };
  if (r.ok) return j; const why = typeof j.error === 'object' ? j.error?.message : j.message ?? j.error; if (r.status === 401) throw new Rejected(`${name} не принял ключ. Скопируйте его ещё раз`); throw new Error(`${name}: ${String(why ?? 'ошибка ' + r.status).slice(0, 200)}`);
}
const json = (auth: string, body?: unknown, method = 'POST'): RequestInit => ({ method: body === undefined ? 'GET' : method, headers: { authorization: auth, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

/* ---------- WhatsApp Cloud API ---------- */
const GRAPH = 'https://graph.facebook.com/v24.0/', wa = <T,>(path: string, init: RequestInit) => ask<T>('WhatsApp', GRAPH + path, init);
/** Meta asks for this word once, when the address is saved. */
export const verifyWord = (k: WhatsApp) => createHmac('sha256', k.appSecret).update('crewmater-whatsapp-v1' + k.phoneId).digest('hex').slice(0, 32);
async function connectWhatsApp(k: WhatsApp, url: string): Promise<Connected> {
  const auth = 'Bearer ' + k.token, nums = (await wa<{ data?: { id: string; display_phone_number: string }[] }>(`${k.wabaId}/phone_numbers?fields=id,display_phone_number`, json(auth))).data ?? [], me = nums.find(n => n.id === k.phoneId);
  if (!me) throw new Rejected('В этом аккаунте WhatsApp нет такого номера. Проверьте оба ID');
  const app = (await wa<{ id: string }>('app', json(auth))).id; if (!/^\d+$/.test(app ?? '')) throw new Rejected('Не удалось узнать приложение по токену');
  const label = me.display_phone_number, before = (await store().getDoc<Box>(doc('whatsapp')))?.data ?? EMPTY, full = { ...k, appId: app }; await save('whatsapp', full, { label, link: 'https://wa.me/' + label.replace(/\D/g, '') }); // Meta calls the address back at once, so the word has to be saved first
  try { await wa(`${app}/subscriptions`, json(`Bearer ${app}|${k.appSecret}`, { object: 'whatsapp_business_account', callback_url: url, verify_token: verifyWord(full), fields: 'messages' })); await wa(`${k.wabaId}/subscribed_apps`, json(auth, {})); }
  catch (e) { await mutateDoc<Box>(doc('whatsapp'), EMPTY, () => before); throw e; } return { label };
}
export const whatsAppSigned = (k: WhatsApp, raw: string, header: string) => same(header, 'sha256=' + createHmac('sha256', k.appSecret).update(raw, 'utf8').digest('hex'));
type WaValue = { metadata?: { phone_number_id?: string }; messages?: { id: string; from?: string; from_user_id?: string; type: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } } }[] };
export function readWhatsApp(k: WhatsApp, body: { entry?: { changes?: { field?: string; value?: WaValue }[] }[] }): Inbound[] {
  return (body.entry ?? []).flatMap(e => e.changes ?? []).filter(c => c.field === 'messages' && c.value?.metadata?.phone_number_id === k.phoneId).flatMap(c => c.value!.messages ?? []).flatMap(m => {
    const phone = /^\d{7,15}$/.test(m.from ?? '') ? '+' + m.from : '', to = phone ? m.from! : m.from_user_id ?? ''; // someone with a username may hide the number
    if (!to || !m.id || ['reaction', 'system', 'unsupported'].includes(m.type)) return []; const i = m.interactive; return [{ id: m.id, who: m.from_user_id || to, to, text: m.text?.body ?? m.button?.text ?? i?.button_reply?.title ?? i?.list_reply?.title ?? '', ...(phone ? { phone } : {}) }];
  });
}
const sendWhatsApp = (k: WhatsApp, to: string, text: string) => wa(`${k.phoneId}/messages`, json('Bearer ' + k.token, { messaging_product: 'whatsapp', recipient_type: 'individual', ...(/^\d+$/.test(to) ? { to } : { recipient: to }), type: 'text', text: { body: text, preview_url: false } }));

/* ---------- Discord: a slash command, because plain messages need a program that never sleeps ---------- */
const dis = <T,>(path: string, init: RequestInit) => ask<T>('Discord', 'https://discord.com/api/v10/' + path, init);
async function connectDiscord(p: { token: string }, url: string): Promise<Connected> {
  const auth = 'Bot ' + p.token, app = await dis<{ id: string; name: string; verify_key: string }>('applications/@me', json(auth)); if (!/^\d+$/.test(app.id ?? '') || !/^[0-9a-f]{64}$/.test(app.verify_key ?? '')) throw new Rejected('Discord не принял токен');
  const before = (await store().getDoc<Box>(doc('discord')))?.data ?? EMPTY, x = { label: app.name, link: `https://discord.com/oauth2/authorize?client_id=${app.id}&scope=bot+applications.commands&permissions=0` }; await save('discord', { ...p, appId: app.id, verifyKey: app.verify_key }, x);
  try { await dis('applications/@me', json(auth, { interactions_endpoint_url: url }, 'PATCH')); await dis(`applications/${app.id}/commands`, json(auth, [{ name: 'crew', type: 1, description: 'Ask the company', description_localizations: { ru: 'Задать вопрос компании' }, contexts: [0, 1], options: [{ type: 3, name: 'text', name_localizations: { ru: 'вопрос' }, description: 'Your question', description_localizations: { ru: 'Ваш вопрос' }, required: true, max_length: 1000 }] }], 'PUT')); }
  catch (e) { await mutateDoc<Box>(doc('discord'), EMPTY, () => before); throw e; } return x;
}
export function discordSigned(k: Discord, raw: string, sig: string, at: string, now = Date.now()) {
  if (!/^[0-9a-f]{128}$/i.test(sig) || !/^\d{1,12}$/.test(at) || Math.abs(now / 1000 - +at) > 300) return false;
  try { return verify(null, Buffer.from(at + raw), createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(k.verifyKey, 'hex')]), format: 'der', type: 'spki' }), Buffer.from(sig, 'hex')); } catch { return false; }
}
type Interaction = { id: string; type: number; token: string; user?: { id: string }; member?: { user: { id: string } }; data?: { name?: string; options?: { name: string; value: unknown }[] } };
export function readDiscord(i: Interaction): Inbound | null { const who = (i.member?.user ?? i.user)?.id, text = i.data?.options?.find(o => o.name === 'text')?.value; return i.type === 2 && i.data?.name === 'crew' && who && typeof text === 'string' ? { id: i.id, who, to: who, text } : null; }
/** Fills in the "thinking" message that only the person who asked can see. */
export const finishDiscord = (k: Discord, token: string, text: string) => dis(`webhooks/${k.appId}/${encodeURIComponent(token)}/messages/@original`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: text.slice(0, 2000), allowed_mentions: { parse: [] } }) });
async function sendDiscord(k: Discord, to: string, text: string) { const a = 'Bot ' + k.token, dm = await dis<{ id: string }>('users/@me/channels', json(a, { recipient_id: to })); await dis(`channels/${dm.id}/messages`, json(a, { content: text.slice(0, 2000), allowed_mentions: { parse: [] } })); }

/* ---------- Teams ---------- */
const teamsToken = async (k: Teams) => (await ask<{ access_token: string }>('Microsoft', `https://login.microsoftonline.com/${k.tenantId}/oauth2/v2.0/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials', client_id: k.appId, client_secret: k.secret, scope: 'https://api.botframework.com/.default' }) })).access_token;
async function connectTeams(k: Teams): Promise<Connected> { try { if (!await teamsToken(k)) throw new Error(); } catch { throw new Rejected('Microsoft не принял эти данные. Проверьте три значения'); } const x = { label: 'Crew в Teams' }; await save('teams', k, x); return x; }
type Jwk = JsonWebKey & { kid?: string; endorsements?: string[] }; let jwks: { at: number; keys: Jwk[] } = { at: 0, keys: [] };
async function msKey(kid: string) {
  const find = () => jwks.keys.find(x => x.kid === kid), age = Date.now() - jwks.at; if (age > 864e5 || (!find() && age > 6e4)) { const o = await ask<{ jwks_uri: string }>('Microsoft', 'https://login.botframework.com/v1/.well-known/openidconfiguration', {}); if (new URL(o.jwks_uri).origin !== 'https://login.botframework.com') return; jwks = { at: Date.now(), keys: (await ask<{ keys: Jwk[] }>('Microsoft', o.jwks_uri, {})).keys }; } return find();
}
export type Activity = { type: string; id?: string; serviceUrl?: string; channelId?: string; text?: string; from?: { id: string }; recipient?: { id: string }; conversation?: { id: string; tenantId?: string }; channelData?: { tenant?: { id?: string } }; entities?: { type: string; text?: string; mentioned?: { id: string } }[] };
/** The rules from Microsoft's "Authentication with the Bot Connector API", one by one. */
export async function teamsSigned(k: Teams, auth: string, a: Activity, now = Date.now()): Promise<boolean> {
  try {
    const [h, p, s, more] = /^Bearer (\S+)$/.exec(auth)?.[1].split('.') ?? []; if (!h || !p || !s || more !== undefined) return false; const read = (x: string) => JSON.parse(Buffer.from(x, 'base64url').toString()), head = read(h), c = read(p);
    if (head.alg !== 'RS256' || c.iss !== 'https://api.botframework.com' || String(c.aud).toLowerCase() !== k.appId.toLowerCase() || !(c.exp * 1000 > now - 3e5) || !(c.nbf * 1000 < now + 3e5)) return false;
    if (a.channelId !== 'msteams' || !a.serviceUrl?.startsWith('https://') || (c.serviceurl ?? c.serviceUrl) !== a.serviceUrl) return false; const from = a.channelData?.tenant?.id ?? a.conversation?.tenantId; if (from && from.toLowerCase() !== k.tenantId.toLowerCase()) return false;
    const key = await msKey(head.kid); return !!key && !!key.endorsements?.includes('msteams') && verify('RSA-SHA256', Buffer.from(h + '.' + p), createPublicKey({ key, format: 'jwk' }), Buffer.from(s, 'base64url'));
  } catch { return false; }
}
export function readTeams(a: Activity): Inbound | null {
  if (a.type !== 'message' || !a.id || !a.from?.id || !a.conversation?.id || !a.serviceUrl) return null; let text = a.text ?? ''; for (const e of a.entities ?? []) if (e.type === 'mention' && e.text && e.mentioned?.id === a.recipient?.id) text = text.replaceAll(e.text, ' ');
  return { id: a.id, who: a.from.id, to: JSON.stringify([a.serviceUrl, a.conversation.id]), text: text.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim() };
}
async function sendTeams(k: Teams, to: string, text: string) { const [url, conv] = JSON.parse(to) as [string, string]; await ask('Teams', `${url.replace(/\/$/, '')}/v3/conversations/${encodeURIComponent(conv)}/activities`, json('Bearer ' + await teamsToken(k), { type: 'message', textFormat: 'plain', text })); }

/* ---------- the same for all ---------- */
export async function connect(c: Channel, input: unknown, url: string): Promise<Connected> {
  if (!cfg.supabaseKey && !cfg.password) throw new Rejected('Сначала задайте пароль сайта'); try { return c === 'whatsapp' ? await connectWhatsApp(KEYS.whatsapp.parse(input), url) : c === 'discord' ? await connectDiscord(KEYS.discord.parse(input), url) : await connectTeams(KEYS.teams.parse(input)); }
  catch (e) { if (e instanceof Rejected || e instanceof z.ZodError) throw e; throw new Rejected((e as Error).message); }
}
export async function disconnect(c: Channel) {
  if (c === 'whatsapp') { const k = await keysOf(c); if (k) await wa(`${k.wabaId}/subscribed_apps`, { method: 'DELETE', headers: { authorization: 'Bearer ' + k.token } }).catch(() => {}); }
  if (c === 'discord') { const k = await keysOf(c); if (k) await dis('applications/@me', json('Bot ' + k.token, { interactions_endpoint_url: null }, 'PATCH')).catch(() => {}); } await mutateDoc<Box>(doc(c), EMPTY, () => EMPTY);
}
export async function deliver(c: Channel, to: string, text: string): Promise<void> {
  const off = () => new Rejected('Канал отключён, ответить туда нельзя'); if (c === 'whatsapp') { const k = await keysOf(c); if (!k) throw off(); await sendWhatsApp(k, to, text); } else if (c === 'discord') { const k = await keysOf(c); if (!k) throw off(); await sendDiscord(k, to, text); } else { const k = await keysOf(c); if (!k) throw off(); await sendTeams(k, to, text); }
}
