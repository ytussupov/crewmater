import { NextResponse } from 'next/server';
import { connect, disconnect, isChannel } from '@/lib/channels';
import { saveDesk } from '@/lib/desk';
import { Rejected } from '@/lib/machine';
import { api } from '@/lib/server';
type P = { channel: string };
const which = async (p: Promise<P>) => { const { channel } = await p; if (!isChannel(channel)) throw new Rejected('Такого канала нет'); return channel; };
export const POST = api<P>(async (req, { params }) => {
  const c = await which(params), host = process.env.VERCEL_PROJECT_PRODUCTION_URL || new URL(req.url).host; if (/^(localhost|127\.|\[)/.test(host)) throw new Rejected('Канал можно подключить только на сайте с https');
  const body = await req.json(), { token } = await saveDesk({}); return NextResponse.json(await connect(c, body, `https://${host}/api/c/${token}/hook/${c}`));
});
export const DELETE = api<P>(async (_req, { params }) => { await disconnect(await which(params)); return NextResponse.json({ ok: true }); });
