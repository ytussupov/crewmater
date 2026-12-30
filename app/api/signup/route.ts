import { NextResponse } from 'next/server';
import { z } from 'zod';
import { open, withSession } from '@/lib/server';
import { address, attempt, tooMany } from '@/lib/session';
import { emailSchema, passwordSchema } from '@/lib/types';
import { getShare } from '@/lib/share';
import { signUp } from '@/lib/users';

export const POST = open(async req => {
  const b = z.object({ email: emailSchema, password: passwordSchema, from: z.string().max(40).optional(), agree: z.literal(true, 'Подтвердите возраст и правила') }).parse(await req.json());
  const day = 'signup:' + address(req), tries = 'signup-try:' + address(req);
  if (await tooMany(day, 5) || await tooMany(tries, 20)) return NextResponse.json({ error: 'С этого адреса уже создали несколько аккаунтов. Попробуйте завтра' }, { status: 429 });
  await attempt(tries);
  const u = await signUp(b.email, b.password, b.from && await getShare(b.from) ? b.from : undefined); await attempt(day, Date.now(), 864e5);
  return withSession(NextResponse.json({ ok: true }), u.id, u.v);
});
