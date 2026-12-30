import { after, NextResponse } from 'next/server';
import { deliver, discordSigned, finishDiscord, isChannel, keysOf, readDiscord, readTeams, readWhatsApp, teamsSigned, verifyWord, whatsAppSigned, type Channel, type Inbound } from '@/lib/channels';
import { missingSetup } from '@/lib/config';
import { fromChannel, openDesk } from '@/lib/desk';
import { same } from '@/lib/session';
import { as } from '@/lib/tenant';
export const maxDuration = 60;
type P = { params: Promise<{ token: string; channel: string }> };
const no = (status = 403) => new Response(status === 400 ? 'Bad request' : 'Forbidden', { status }), log = (e: unknown) => console.error('channel', (e as Error).message);
const answer = async (token: string, c: Channel, m: Inbound, send: (t: string) => Promise<unknown>) => { const t = await fromChannel(token, c, m); if (t) await send(t); };

/** Meta checks the address once, when it is saved. */
export async function GET(req: Request, { params }: P) {
  const { token, channel } = await params; if (channel !== 'whatsapp' || missingSetup().length) return no(); const o = await openDesk(token), k = o && await as(o.who, () => keysOf('whatsapp')), q = new URL(req.url).searchParams, ch = q.get('hub.challenge') ?? '';
  return k && q.get('hub.mode') === 'subscribe' && same(q.get('hub.verify_token') ?? '', verifyWord(k)) && /^[\w-]{1,200}$/.test(ch) ? new Response(ch, { headers: { 'content-type': 'text/plain' } }) : no();
}
export async function POST(req: Request, { params }: P) {
  const { token, channel: c } = await params; if (!isChannel(c) || missingSetup().length || +(req.headers.get('content-length') ?? 0) > 1_000_000) return no(); const o = await openDesk(token); if (!o) return no(); const raw = await req.text(), h = (n: string) => req.headers.get(n) ?? '', inside = <T,>(f: () => Promise<T>) => as(o.who, f); if (raw.length > 1_000_000) return no();
  const parse = () => { try { const j = JSON.parse(raw); return j && typeof j === 'object' ? j : null; } catch { return null; } };
  if (c === 'whatsapp') {
    const k = await inside(() => keysOf(c)); if (!k || !whatsAppSigned(k, raw, h('x-hub-signature-256'))) return no(); const b = parse(); if (!b) return no(400);
    const list = readWhatsApp(k, b).slice(0, 50); after(async () => { for (const m of list) await answer(token, c, m, t => inside(() => deliver(c, m.to, t))).catch(log); }); return NextResponse.json({ ok: true });
  }
  if (c === 'discord') {
    const k = await inside(() => keysOf(c)); if (!k || !discordSigned(k, raw, h('x-signature-ed25519'), h('x-signature-timestamp'))) return new Response('Bad signature', { status: 401 }); const i = parse(); if (!i) return no(400); if (i.type === 1) return NextResponse.json({ type: 1 });
    if (!o.desk.on) return NextResponse.json({ type: 4, data: { flags: 64, content: 'Здесь сейчас не отвечают. Напишите позже.' } });
    const m = readDiscord(i); if (!m) return NextResponse.json({ type: 4, data: { flags: 64, content: 'Напишите вопрос командой /crew.' } });
    after(async () => { const t = await fromChannel(token, c, m).catch(e => { log(e); return ''; }); await finishDiscord(k, i.token, t || 'Сообщение передано. Вам ответит человек.').catch(log); }); return NextResponse.json({ type: 5, data: { flags: 64 } }); // only the person who asked sees the answer
  }
  const k = await inside(() => keysOf(c)), a = parse(); if (!k || !a || !await teamsSigned(k, h('authorization'), a)) return no(); const m = readTeams(a); if (m) after(() => answer(token, c, m, t => inside(() => deliver(c, m.to, t))).catch(log)); return NextResponse.json({});
}
