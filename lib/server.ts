import { cookies } from 'next/headers';
import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { run } from './agent.ts';
import { cfg, missingSetup } from './config.ts';
import { Rejected } from './machine.ts';
import { DAYS, newSession, readSession, same } from './session.ts';
import { as, keep, OWNER, type Tenant } from './tenant.ts';
import { asTenant, findUser } from './users.ts';
export { same };

export const COOKIE = 'sc_session';
/** Who is asking. Without a password the app only opens on a local machine, never on Vercel (missingSetup stops it there). */
export async function me(): Promise<Tenant | null> {
  if (!cfg.password) return OWNER;
  const s = readSession((await cookies()).get(COOKIE)?.value ?? ''); if (!s) return null;
  if (s.uid === OWNER.uid) return OWNER;
  const u = await findUser(s.uid); return u && !u.blocked && u.v === s.v ? asTenant(u) : null;
}
export const withSession = (r: NextResponse, uid: string, v: number) => { r.cookies.set(COOKIE, newSession(uid, v), { httpOnly: true, sameSite: 'lax', secure: cfg.onVercel, path: '/', maxAge: DAYS * 86400 }); return r; };

const fail = (e: unknown) => {
  if (e instanceof Rejected) return NextResponse.json({ error: e.message }, { status: 409 });
  if (e instanceof z.ZodError) return NextResponse.json({ error: e.issues[0]?.message ?? 'Неверные данные' }, { status: 400 });
  if (e instanceof SyntaxError) return NextResponse.json({ error: 'Неверный JSON' }, { status: 400 });
  console.error(e); return NextResponse.json({ error: 'Ошибка сервера. Подробности в логах' }, { status: 500 });
};
// JSON only: a form on another site cannot send this type, so it cannot act for someone.
const notJson = (req: Request) => req.method !== 'GET' && !req.headers.get('content-type')?.startsWith('application/json');
type H<P> = (req: Request, ctx: { params: Promise<P> }) => Promise<Response>;
export const api = <P = object>(f: H<P>, only?: 'owner'): H<P> => async (req, ctx) => {
  if (missingSetup().length) return NextResponse.json({ error: 'Настройка не закончена' }, { status: 503 });
  if (notJson(req)) return NextResponse.json({ error: 'Нужен JSON' }, { status: 415 });
  try {
    const t = await me(); if (!t) return NextResponse.json({ error: 'Войдите в аккаунт' }, { status: 401 });
    if (only && !t.owner) return NextResponse.json({ error: 'Это может только владелец сайта' }, { status: 403 });
    return await as(t, () => f(req, ctx));
  } catch (e) { return fail(e); }
};
/** For sign-up and sign-in, where nobody is known yet. */
export const open = (f: (req: Request) => Promise<Response>) => async (req: Request) => {
  if (missingSetup().length || !cfg.password) return NextResponse.json({ error: 'Настройка не закончена' }, { status: 503 });
  if (notJson(req)) return NextResponse.json({ error: 'Нужен JSON' }, { status: 415 });
  try { return await f(req); } catch (e) { return fail(e); }
};
/** Answer now, keep working in the background of the same function, still as the same person. */
export const later = (f: () => Promise<unknown>) => after(keep(() => f().catch(e => console.error('later', e))));
export const kick = (id: string) => later(() => run(id));
