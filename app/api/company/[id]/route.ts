import { NextResponse } from 'next/server';
import { dropFact, editFact, factSchema } from '@/lib/company';
import { api } from '@/lib/server';
type P = { id: string };
export const PATCH = api<P>(async (req, { params }) => { await editFact((await params).id, factSchema.partial().parse(await req.json())); return NextResponse.json({ ok: true }); });
export const DELETE = api<P>(async (_req, { params }) => { await dropFact((await params).id); return NextResponse.json({ ok: true }); });
