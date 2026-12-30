import { NextResponse } from 'next/server';
import { removeProject } from '@/lib/agent';
import { api } from '@/lib/server';
export const DELETE = api<{ id: string }>(async (_req, { params }) => { await removeProject((await params).id); return NextResponse.json({ ok: true }); });
