import { createHmac, timingSafeEqual } from 'node:crypto';
import { incomingTurnSchema, type IncomingTurn, type Job, type Notifier } from './contracts.ts';
import type { Db } from './db.ts';

export function verifySlack(secret: string, raw: string, ts: string | null, sig: string | null, now = Date.now()): boolean {
  if (!ts || !sig || !/^\d+$/.test(ts) || Math.abs(now / 1000 - +ts) > 300) return false;
  const want = Buffer.from('v0=' + createHmac('sha256', secret).update(`v0:${ts}:${raw}`).digest('hex')), got = Buffer.from(sig); return want.length === got.length && timingSafeEqual(want, got);
}
/** Turns a Slack event into a turn, or null when the agent has no business reading it. */
export async function slackTurn(db: Db, body: any): Promise<IncomingTurn | null> {
  const e = body?.event; if (body?.type !== 'event_callback' || !e?.user || e.bot_id || e.subtype) return null;
  const dm = e.type === 'message' && e.channel_type === 'im', called = e.type === 'app_mention', reply = e.type === 'message' && !!e.thread_ts; if (!dm && !called && !reply) return null;
  const ws = await db.system(async t => (await t.q(`select workspace_id from installations where surface = 'slack' and external_team_id = $1`, [body.team_id]))[0]?.workspace_id); if (!ws) return null;
  const thread = e.thread_ts ?? e.ts;
  const who = await db.tx(ws, async t => {
    if (!dm && !(await t.q(`select 1 from channels where surface = 'slack' and external_id = $1 and left_at is null`, [e.channel])).length) return null;
    if (reply && !called && !dm && !(await t.q(`select 1 from jobs where surface = 'slack' and channel_id = $1 and thread_id = $2`, [e.channel, thread])).length) return null; // a thread it was not called into
    return (await t.q(`select id, role from members where surface = 'slack' and external_id = $1`, [e.user]))[0];
  }); if (!who) return null;
  // Slack repeats a delivery it thinks was lost, and sends a mention inside a thread as two events. The message itself is the key, first one wins.
  if (!(await db.system(t => t.q(`insert into inbound_events (surface, event_id) values ('slack', $1) on conflict do nothing returning event_id`, [`${body.team_id}:${e.channel}:${e.ts}`]))).length) return null;
  return incomingTurnSchema.parse({ event_id: body.event_id, workspace_id: ws, channel_id: e.channel, thread_id: thread, actor_id: who.id, surface: 'slack', text: String(e.text ?? '').replace(/<@[A-Z0-9]+>/g, '').trim(), permissions: { role: who.role, channel_visible: true } });
}
/** A pressed button: who pressed is taken from Slack's signed payload, what it allows from our database. */
export async function slackDecision(db: Db, p: any): Promise<{ ws: string; member: string; approval: string; yes: boolean } | null> {
  const a = p?.actions?.[0]; if (p?.type !== 'block_actions' || !['approve', 'reject'].includes(a?.action_id) || !/^[0-9a-f-]{36}$/.test(a.value ?? '')) return null;
  const ws = await db.system(async t => (await t.q(`select workspace_id from installations where surface = 'slack' and external_team_id = $1`, [p.team?.id]))[0]?.workspace_id); if (!ws) return null;
  const [m] = await db.tx(ws, t => t.q(`select id from members where surface = 'slack' and external_id = $1`, [p.user?.id])); return m ? { ws, member: m.id, approval: a.value, yes: a.action_id === 'approve' } : null;
}
const plain = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!); // stops @channel and fake links
export const slackNotifier = (token: (ws: string) => Promise<string>, http: typeof fetch = fetch): Notifier => {
  const post = async (j: Job, body: object) => { const r = await http('https://slack.com/api/chat.postMessage', { method: 'POST', signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${await token(j.workspace_id)}`, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ channel: j.channel_id, thread_ts: j.thread_id, ...body }) }), d = await r.json() as { ok: boolean; error?: string }; if (!d.ok) throw new Error('Slack: ' + d.error); };
  return {
    say: (j, text) => post(j, { text: plain(text).slice(0, 3900) }),
    askApproval: (j, a) => { const btn = (id: string, text: string, style: string) => ({ type: 'button', action_id: id, value: a.id, style, text: { type: 'plain_text', text } }); return post(j, { text: `Нужно решение: ${a.tool}`, blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `*Нужно решение: ${plain(a.tool)}*\n${a.why}. Действует до ${a.expires_at.toISOString().slice(0, 16).replace('T', ' ')} UTC\n\`\`\`${plain(JSON.stringify(a.preview, null, 2)).slice(0, 2500)}\`\`\`` } }, { type: 'actions', elements: [btn('approve', 'Разрешить', 'primary'), btn('reject', 'Отклонить', 'danger')] }] }); },
  };
};

const text = (status: number, body = '') => new Response(body, { status });
/** One endpoint for events and buttons. It only writes to the database, so it answers well inside Slack's three seconds; the worker does the job. */
export const slackHttp = (o: { secret: string; db: Db; agent: { receive(t: IncomingTurn): Promise<string>; decideApproval(ws: string, id: string, member: string, yes: boolean): Promise<{ jobId: string } | { error: string }> }; wake(): void }) => async (req: Request): Promise<Response> => {
  const raw = await req.text(); if (!verifySlack(o.secret, raw, req.headers.get('x-slack-request-timestamp'), req.headers.get('x-slack-signature'))) return text(401);
  if (req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    const d = await slackDecision(o.db, JSON.parse(new URLSearchParams(raw).get('payload') ?? 'null')); if (!d) return text(200);
    const r = await o.agent.decideApproval(d.ws, d.approval, d.member, d.yes); if ('jobId' in r) o.wake(); return text(200, 'error' in r ? r.error : '');
  }
  const body = JSON.parse(raw); if (body.type === 'url_verification') return text(200, body.challenge);
  const turn = await slackTurn(o.db, body); if (!turn) return text(200);
  try { await o.agent.receive(turn); } catch (e) { await o.db.system(t => t.q(`delete from inbound_events where surface = 'slack' and event_id = $1`, [`${body.team_id}:${body.event.channel}:${body.event.ts}`])); console.error('slack', (e as Error).message); return text(500); } // Slack will deliver it again
  o.wake(); return text(200);
};
