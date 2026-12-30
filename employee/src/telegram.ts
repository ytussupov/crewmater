import { createHmac, timingSafeEqual } from 'node:crypto';
import { incomingTurnSchema, type IncomingTurn, type Job, type Notifier } from './contracts.ts';
import type { Db } from './db.ts';

/** Telegram does not sign requests. It repeats the secret given to setWebhook, so that secret is derived from the bot token. */
export const telegramSecret = (token: string) => createHmac('sha256', token).update('employee-webhook-v1').digest('hex');
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
/** A linked chat has a row in installations: chat id → workspace. A private chat is one conversation, a group topic is a thread. */
const workspace = (db: Db, chat: unknown) => db.system(async t => (await t.q(`select workspace_id from installations where surface = 'telegram' and external_team_id = $1`, [String(chat)]))[0]?.workspace_id as string | undefined);
const thread = (m: any) => m.chat.type === 'private' ? 'main' : String(m.is_topic_message ? m.message_thread_id : m.reply_to_message?.message_id ?? m.message_id);

export async function telegramTurn(db: Db, u: any, bot: { id: number; username: string }): Promise<IncomingTurn | null> {
  const m = u?.message, text = String(m?.text ?? m?.caption ?? '').trim(); if (!m?.from || m.from.is_bot || m.sender_chat || !text || text.startsWith('/start')) return null;
  const dm = m.chat.type === 'private', tag = new RegExp(`@${bot.username}\\b`, 'gi'); if (!dm && !tag.test(text) && m.reply_to_message?.from?.id !== bot.id) return null; // in a group the agent reads only what is addressed to it
  const ws = await workspace(db, m.chat.id); if (!ws) return null;
  const who = await db.tx(ws, async t => (await t.q(`select 1 from channels where surface = 'telegram' and external_id = $1 and left_at is null`, [String(m.chat.id)])).length ? (await t.q(`select id, role from members where surface = 'telegram' and external_id = $1`, [String(m.from.id)]))[0] : null); if (!who) return null;
  if (!(await db.system(t => t.q(`insert into inbound_events (surface, event_id) values ('telegram', $1) on conflict do nothing returning event_id`, [`${bot.id}:${u.update_id}`]))).length) return null;
  return incomingTurnSchema.parse({ event_id: String(u.update_id), workspace_id: ws, channel_id: String(m.chat.id), thread_id: thread(m), actor_id: who.id, surface: 'telegram', text: text.replace(tag, '').trim() || text, permissions: { role: who.role, channel_visible: true } });
}
/** Who pressed comes from Telegram, what it allows comes from our database. */
export async function telegramDecision(db: Db, q: any): Promise<{ ws: string; member: string; approval: string; yes: boolean } | null> {
  const x = /^([yn]):([0-9a-f-]{36})$/.exec(q?.data ?? ''); if (!x || !q.message) return null; const ws = await workspace(db, q.message.chat.id); if (!ws) return null;
  const [m] = await db.tx(ws, t => t.q(`select id from members where surface = 'telegram' and external_id = $1`, [String(q.from.id)])); return m ? { ws, member: m.id, approval: x[2]!, yes: x[1] === 'y' } : null;
}
export const telegramApi = (token: string, http: typeof fetch = fetch) => async (method: string, body: object) => {
  const r = await http(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', signal: AbortSignal.timeout(10_000), headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { throw new Error('Telegram не отвечает'); }); // the address holds the token: never let it into a log
  const d = await r.json().catch(() => ({})) as { ok?: boolean; description?: string }; if (!d.ok) throw new Error('Telegram: ' + (d.description ?? r.status));
};
/** Plain text without a parse mode: nothing in a stranger's text can become a link or a mention. */
export const telegramNotifier = (api: ReturnType<typeof telegramApi>): Notifier => {
  const to = (j: Job) => ({ chat_id: j.channel_id, ...(j.thread_id === 'main' ? {} : { reply_parameters: { message_id: Number(j.thread_id), allow_sending_without_reply: true } }), link_preview_options: { is_disabled: true } });
  return {
    say: (j, text) => api('sendMessage', { ...to(j), text: text.slice(0, 4000) }),
    askApproval: (j, a) => api('sendMessage', { ...to(j), text: `Нужно решение: ${a.tool}\n${a.why}. Действует до ${a.expires_at.toISOString().slice(0, 16).replace('T', ' ')} UTC\n\n${JSON.stringify(a.preview, null, 2).slice(0, 3000)}`, reply_markup: { inline_keyboard: [[{ text: 'Разрешить', callback_data: `y:${a.id}` }, { text: 'Отклонить', callback_data: `n:${a.id}` }]] } }),
  };
};
/** Sends each job's messages to the place it came from. */
export const bySurface = (m: Partial<Record<string, Notifier>>): Notifier => { const at = (j: Job) => m[j.surface] ?? (() => { throw new Error('Нет канала ' + j.surface); })(); return { say: async (j, s) => at(j).say(j, s), askApproval: async (j, a) => at(j).askApproval(j, a) }; };

export const telegramHttp = (o: { token: string; bot: { id: number; username: string }; db: Db; api: ReturnType<typeof telegramApi>; agent: { receive(t: IncomingTurn): Promise<string>; decideApproval(ws: string, id: string, member: string, yes: boolean): Promise<{ jobId: string } | { error: string }> }; wake(): void }) => async (req: Request): Promise<Response> => {
  const reply = (status: number) => new Response('', { status }); if (!same(req.headers.get('x-telegram-bot-api-secret-token') ?? '', telegramSecret(o.token))) return reply(401);
  const u = await req.json().catch(() => null) as any; if (!u) return reply(400);
  if (u.callback_query) {
    const q = u.callback_query, d = await telegramDecision(o.db, q), r = d ? await o.agent.decideApproval(d.ws, d.approval, d.member, d.yes) : { error: 'Нет доступа' }, ok = 'jobId' in r; if (ok) o.wake();
    if (ok) await o.api('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id }).catch(() => {});
    await o.api('answerCallbackQuery', { callback_query_id: q.id, text: ok ? d!.yes ? 'Разрешено' : 'Отклонено' : (r as { error: string }).error, show_alert: !ok }).catch(() => {}); return reply(200);
  }
  const turn = await telegramTurn(o.db, u, o.bot); if (!turn) return reply(200);
  try { await o.agent.receive(turn); } catch (e) { await o.db.system(t => t.q(`delete from inbound_events where surface = 'telegram' and event_id = $1`, [`${o.bot.id}:${u.update_id}`])); console.error('telegram', (e as Error).message); return reply(500); } // Telegram will deliver it again
  o.wake(); return reply(200);
};
