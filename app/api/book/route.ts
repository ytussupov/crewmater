import { NextResponse } from 'next/server';
import { saveSetup, setupSchema } from '@/lib/deals';
import { api } from '@/lib/server';
export const PATCH = api(async req => { await saveSetup(setupSchema.partial().parse(await req.json())); return NextResponse.json({ ok: true }); });
