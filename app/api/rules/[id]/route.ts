import { NextResponse } from 'next/server';
import { z } from 'zod';
import { dropRule, editRule } from '@/lib/rules';
import { api } from '@/lib/server';
type P = { id: string };
export const PATCH = api<P>(async (req, { params }) => { await editRule((await params).id, z.object({ active: z.boolean() }).parse(await req.json())); return NextResponse.json({ ok: true }); });
export const DELETE = api<P>(async (_req, { params }) => { await dropRule((await params).id); return NextResponse.json({ ok: true }); });
