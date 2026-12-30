import { NextResponse } from 'next/server';
import { z } from 'zod';
import { forget } from '@/lib/growth';
import { unlink } from '@/lib/bot';
import { Rejected } from '@/lib/machine';
import { api, COOKIE, withSession } from '@/lib/server';
import { attempt, tooMany } from '@/lib/session';
import { tenant } from '@/lib/tenant';
import { passwordSchema } from '@/lib/types';
import { checkPassword, removeUser, setPassword } from '@/lib/users';

async function confirm(password: string) {
  const t = tenant(), k = 'confirm:' + t.uid; if (t.owner) throw new Rejected('Пароль владельца меняется в Vercel, переменная APP_PASSWORD');
  if (await tooMany(k, 10)) throw new Rejected('Слишком много попыток. Подождите 15 минут');
  if (!await checkPassword(t.email, password)) { await attempt(k); throw new Rejected('Текущий пароль не подошёл'); }
  return t;
}
export const maxDuration = 120;
export const PATCH = api(async req => {
  const b = z.object({ old: z.string().max(200), password: passwordSchema }).parse(await req.json()), t = await confirm(b.old), u = (await setPassword(t.uid, b.password))!;
  return withSession(NextResponse.json({ ok: true }), u.id, u.v);
});
export const DELETE = api(async req => {
  const { old } = z.object({ old: z.string().max(200) }).parse(await req.json()), t = await confirm(old);
  await removeUser(t.uid); await unlink(t.uid); await forget(t.uid); const r = NextResponse.json({ ok: true }); r.cookies.delete(COOKIE); return r;
});
