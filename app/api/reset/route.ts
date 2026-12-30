import { NextResponse } from 'next/server';
import { z } from 'zod';
import { open, withSession } from '@/lib/server';
import { address, attempt, tooMany } from '@/lib/session';
import { passwordSchema } from '@/lib/types';
import { useReset } from '@/lib/users';
export const POST = open(async req => {
  const b = z.object({ token: z.string().min(20, 'Откройте ссылку целиком').max(80), password: passwordSchema }).parse(await req.json()), k = 'reset:' + address(req);
  if (await tooMany(k, 10)) return NextResponse.json({ error: 'Слишком много попыток. Подождите 15 минут' }, { status: 429 });
  await attempt(k); const u = await useReset(b.token, b.password);
  return withSession(NextResponse.json({ ok: true }), u.id, u.v);
});
