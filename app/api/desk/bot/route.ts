import { NextResponse } from 'next/server';
import { z } from 'zod';
import { connectBot, dropBot } from '@/lib/desk';
import { Rejected } from '@/lib/machine';
import { api } from '@/lib/server';
export const POST = api(async req => {
  const { token } = z.object({ token: z.string().trim().regex(/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/, 'Это не похоже на токен. Скопируйте его из ответа @BotFather целиком') }).parse(await req.json()), host = process.env.VERCEL_PROJECT_PRODUCTION_URL || new URL(req.url).host;
  if (/^(localhost|127\.|\[)/.test(host)) throw new Rejected('Бота можно подключить только на сайте с https'); return NextResponse.json({ username: await connectBot(token, 'https://' + host) });
});
export const DELETE = api(async () => { await dropBot(); return NextResponse.json({ ok: true }); });
