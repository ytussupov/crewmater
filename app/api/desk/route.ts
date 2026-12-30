import { NextResponse } from 'next/server';
import { z } from 'zod';
import { saveDesk } from '@/lib/desk';
import { api } from '@/lib/server';
export const PATCH = api(async req => { await saveDesk(z.object({ on: z.boolean(), auto: z.boolean(), greeting: z.string().trim().max(300) }).partial().parse(await req.json())); return NextResponse.json({ ok: true }); });
