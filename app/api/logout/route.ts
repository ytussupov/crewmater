import { NextResponse } from 'next/server';
import { api, COOKIE } from '@/lib/server';
export const POST = api(async () => { const r = NextResponse.json({ ok: true }); r.cookies.delete(COOKIE); return r; });
