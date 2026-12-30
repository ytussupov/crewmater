import { NextResponse } from 'next/server';
import { z } from 'zod';
import { leadDone } from '@/lib/desk';
import { api } from '@/lib/server';
export const PATCH = api<{ id: string }>(async (req, { params }) => { await leadDone((await params).id, z.object({ done: z.boolean() }).parse(await req.json()).done); return NextResponse.json({ ok: true }); });
