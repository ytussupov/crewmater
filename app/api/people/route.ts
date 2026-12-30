import { NextResponse } from 'next/server';
import { z } from 'zod';
import { cfg } from '@/lib/config';
import { api } from '@/lib/server';
import { rawStore } from '@/lib/store';
import { people, setOpen } from '@/lib/users';
export const dynamic = 'force-dynamic';
export const GET = api(async () => {
  const [b, spend] = await Promise.all([people(), rawStore().spendRows('u')]);
  return NextResponse.json({ open: b.open, max: cfg.maxUsers, users: b.users.map(u => ({ id: u.id, email: u.email, at: u.at, blocked: !!u.blocked, usd: spend.filter(s => s.projectId.startsWith(u.id + '-')).reduce((a, s) => a + s.usd, 0) })).sort((a, c) => c.at - a.at) });
}, 'owner');
export const PATCH = api(async req => { await setOpen(z.object({ open: z.boolean() }).parse(await req.json()).open); return NextResponse.json({ ok: true }); }, 'owner');
