import { NextResponse } from 'next/server';
import { getBot, newCode, unlink } from '@/lib/bot';
import { Rejected } from '@/lib/machine';
import { api } from '@/lib/server';
import { tg } from '@/lib/telegram';
import { tenant } from '@/lib/tenant';

export const POST = api(async () => {
  const bot = await getBot(); if (!bot) throw new Rejected('Владелец сайта ещё не подключил бота');
  const name = bot.username || (await tg<{ username: string }>('getMe', {}).catch(e => { throw new Rejected((e as Error).message); })).username;
  return NextResponse.json({ url: `https://t.me/${name}?start=${await newCode()}` });
});
export const DELETE = api(async () => { await unlink(tenant().uid); return NextResponse.json({ ok: true }); });
