import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sendDraft } from '@/lib/drafts';
import { api } from '@/lib/server';
export const POST = api<{ id: string }>(async (req, { params }) => { await sendDraft((await params).id, z.object({ text: z.string().trim().min(1).max(2000) }).parse(await req.json()).text); return NextResponse.json({ ok: true }); });
