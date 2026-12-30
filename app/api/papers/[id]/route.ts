import { NextResponse } from 'next/server';
import { z } from 'zod';
import { Rejected } from '@/lib/machine';
import { docx, dropPaper, getPaper, savePaper } from '@/lib/papers';
import { api } from '@/lib/server';
type P = { id: string };
export const GET = api<P>(async (req, { params }) => {
  const { id } = await params; if (new URL(req.url).searchParams.get('as') !== 'docx') { const p = await getPaper(id); if (!p) throw new Rejected('Документ не найден'); return NextResponse.json(p); }
  const f = await docx(id); return new Response(new Uint8Array(f.data), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}.docx`, 'cache-control': 'no-store' } });
});
export const PUT = api<P>(async (req, { params }) => NextResponse.json(await savePaper({ id: (await params).id, ...z.object({ title: z.string().trim().min(1).max(120), text: z.string().max(40_000) }).parse(await req.json()) })));
export const DELETE = api<P>(async (_req, { params }) => { await dropPaper((await params).id); return NextResponse.json({ ok: true }); });
