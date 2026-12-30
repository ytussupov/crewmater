import { NextResponse } from 'next/server';
import { z } from 'zod';
import { cfg } from '@/lib/config';
import { open, same, withSession } from '@/lib/server';
import { address, attempt, tooMany } from '@/lib/session';
import { emailSchema } from '@/lib/types';
import { checkPassword } from '@/lib/users';

/** Without an email this is the owner of the site. */
export const POST = open(async req => {
  const { email, password } = z.object({ email: z.union([z.literal(''), emailSchema]).default(''), password: z.string().min(1, 'Введите пароль').max(200) }).parse(await req.json());
  const ip = 'login-ip:' + address(req), who = `login:${email || 'owner'}:${address(req)}`;
  if (await tooMany(ip, 30) || await tooMany(who, 10)) return NextResponse.json({ error: 'Слишком много попыток. Подождите 15 минут' }, { status: 429 });
  await new Promise(r => setTimeout(r, 500)); // slows guessing down
  if (!email) { if (same(password, cfg.password)) return withSession(NextResponse.json({ ok: true }), 'main', 0); }
  else { const u = await checkPassword(email, password); if (u) return withSession(NextResponse.json({ ok: true }), u.id, u.v); }
  await attempt(ip); await attempt(who);
  return NextResponse.json({ error: email ? 'Почта или пароль не подошли' : 'Пароль не подошёл' }, { status: 401 });
});
