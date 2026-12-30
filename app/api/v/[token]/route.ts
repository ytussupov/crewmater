import { NextResponse } from 'next/server';
import { z } from 'zod';
import { api, open } from '@/lib/server';
import { address, attempt, tooMany } from '@/lib/session';
import { bump, openShare, setOff } from '@/lib/share';
import { Rejected } from '@/lib/machine';

type P = { params: Promise<{ token: string }> };
/** Called once per browser when the video starts, or when a visitor complains. */
export const POST = (req: Request, { params }: P) => open(async req => {
  const { token } = await params, { type } = z.object({ type: z.enum(['view', 'report']) }).parse(await req.json()), name = `sc_${type}_${token}`;
  if (new RegExp(`(^|; )${name}=1`).test(req.headers.get('cookie') ?? '') || !await openShare(token)) return NextResponse.json({ ok: true });
  if (type === 'report') { const k = 'report:' + address(req); if (await tooMany(k, 10)) throw new Rejected('Жалоб с этого адреса уже много'); await attempt(k, Date.now(), 864e5); }
  await bump(token, type === 'view' ? 'views' : 'reports'); const r = NextResponse.json({ ok: true }); r.cookies.set(name, '1', { httpOnly: true, sameSite: 'lax', path: '/api/v/' + token, maxAge: 30 * 86400 }); return r;
})(req);
export const PATCH = api<{ token: string }>(async (req, { params }) => { await setOff((await params).token, z.object({ off: z.boolean() }).parse(await req.json()).off); return NextResponse.json({ ok: true }); }, 'owner');
