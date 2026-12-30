import { after, NextResponse } from 'next/server';
import { missingSetup } from '@/lib/config';
import { botAllowed, fromBot } from '@/lib/desk';
export const maxDuration = 60;
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; if (missingSetup().length || !await botAllowed(token, req.headers.get('x-telegram-bot-api-secret-token') ?? '')) return new Response('Forbidden', { status: 403 });
  const u = await req.json().catch(() => null); if (!Number.isInteger(u?.update_id)) return new Response('Bad request', { status: 400 }); after(() => fromBot(token, u).catch(e => console.error('company bot', (e as Error).message))); return NextResponse.json({ ok: true });
}
