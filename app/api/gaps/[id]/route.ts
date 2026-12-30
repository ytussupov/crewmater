import { NextResponse } from 'next/server';
import { z } from 'zod';
import { duty } from '@/lib/duty';
import { forget, learn } from '@/lib/lessons';
import { api, later } from '@/lib/server';
export const POST = api<{ id: string }>(async (req, { params }) => { const title = await learn((await params).id, z.object({ title: z.string().max(80), text: z.string().trim().min(1, 'Напишите ответ').max(2000) }).parse(await req.json())); later(() => duty()); return NextResponse.json({ title }); });
export const DELETE = api<{ id: string }>(async (_req, { params }) => { await forget((await params).id); return NextResponse.json({ ok: true }); });
