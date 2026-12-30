import { NextResponse } from 'next/server';
import { z } from 'zod';
import { setPay, settle } from '@/lib/plans';
import { api } from '@/lib/server';
export const PATCH = api(async req => { const b = z.object({ id: z.string().max(12), paid: z.boolean() }).parse(await req.json()); return NextResponse.json(await settle(b.id, b.paid)); }, 'owner');
export const PUT = api(async req => { await setPay(z.object({ text: z.string().trim().max(500), contact: z.string().trim().max(200) }).parse(await req.json())); return NextResponse.json({ ok: true }); }, 'owner');
