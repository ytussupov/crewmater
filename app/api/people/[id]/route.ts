import { NextResponse } from 'next/server';
import { z } from 'zod';
import { Rejected } from '@/lib/machine';
import { api } from '@/lib/server';
import { forget } from '@/lib/growth';
import { unlink } from '@/lib/bot';
import { removeUser, resetLink, setBlocked } from '@/lib/users';
type P = { id: string };
export const maxDuration = 120;
export const PATCH = api<P>(async (req, { params }) => { if (!await setBlocked((await params).id, z.object({ blocked: z.boolean() }).parse(await req.json()).blocked)) throw new Rejected('Такого аккаунта нет'); return NextResponse.json({ ok: true }); }, 'owner');
/** A one-time link for someone who forgot the password. */
export const POST = api<P>(async (_req, { params }) => { const token = await resetLink((await params).id); if (!token) throw new Rejected('Такого аккаунта нет'); return NextResponse.json({ token }); }, 'owner');
export const DELETE = api<P>(async (_req, { params }) => { const { id } = await params; await removeUser(id); await unlink(id); await forget(id); return NextResponse.json({ ok: true }); }, 'owner');
