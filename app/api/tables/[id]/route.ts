import { NextResponse } from 'next/server';
import { api } from '@/lib/server';
import { dropTable } from '@/lib/tables';
export const DELETE = api<{ id: string }>(async (_req, { params }) => { await dropTable((await params).id); return NextResponse.json({ ok: true }); });
