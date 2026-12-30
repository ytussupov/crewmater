import { NextResponse } from 'next/server';
import { activity, measure } from '@/lib/growth';
import { getPay, orders, revenue } from '@/lib/plans';
import { api } from '@/lib/server';
import { allShares } from '@/lib/share';
import { people } from '@/lib/users';
export const dynamic = 'force-dynamic';
export const GET = api(async () => { const [b, a, s] = await Promise.all([people(), activity(), allShares()]); return NextResponse.json({ money: await revenue(), orders: (await orders()).slice(-100).reverse(), pay: await getPay(), m: measure(b.users, a, s), shares: s.map(({ token, title, views, reports, off, at, uid }) => ({ token, title, views, reports, off: !!off, at, who: b.users.find(u => u.id === uid)?.email ?? 'Вы' })) }); }, 'owner');
