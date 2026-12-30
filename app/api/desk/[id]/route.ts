import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fromHuman, readDialog, takeOver } from '@/lib/desk';
import { api } from '@/lib/server';
type P = { id: string };
export const GET = api<P>(async (_req, { params }) => NextResponse.json(await readDialog((await params).id)));
export const POST = api<P>(async (req, { params }) => { await fromHuman((await params).id, z.object({ text: z.string().max(2000) }).parse(await req.json()).text); return NextResponse.json({ ok: true }); });
export const PATCH = api<P>(async (req, { params }) => { await takeOver((await params).id, z.object({ human: z.boolean() }).parse(await req.json()).human); return NextResponse.json({ ok: true }); });
