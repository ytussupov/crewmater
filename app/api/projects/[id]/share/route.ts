import { NextResponse } from 'next/server';
import { api } from '@/lib/server';
import { shareUrl, shareVideo, unshare } from '@/lib/share';
type P = { id: string };
export const POST = api<P>(async (req, { params }) => NextResponse.json({ url: shareUrl(await shareVideo((await params).id), new URL(req.url).origin) }));
export const DELETE = api<P>(async (_req, { params }) => { await unshare((await params).id); return NextResponse.json({ ok: true }); });
