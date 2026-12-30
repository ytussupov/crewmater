import { NextResponse } from 'next/server';
import { dropItem, editItem, itemSchema } from '@/lib/deals';
import { api } from '@/lib/server';
type P = { id: string };
export const PUT = api<P>(async (req, { params }) => { await editItem((await params).id, itemSchema.parse(await req.json())); return NextResponse.json({ ok: true }); });
export const DELETE = api<P>(async (_req, { params }) => { await dropItem((await params).id); return NextResponse.json({ ok: true }); });
