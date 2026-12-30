import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fromClient, messages } from '@/lib/desk';
import { Rejected } from '@/lib/machine';
import { open } from '@/lib/server';
import { address, attempt, tooMany } from '@/lib/session';
export const maxDuration = 60;
const body = z.object({ dialog: z.string().max(20).default(''), text: z.string().trim().max(1000).optional() });
/** The public chat. Without text it returns the talk so far, so an answer written by a person shows up too. */
export const POST = (req: Request, { params }: { params: Promise<{ token: string }> }) => open(async req => {
  const { token } = await params, { dialog, text } = body.parse(await req.json());
  if (!text) return NextResponse.json({ dialog, lines: await messages(token, dialog) });
  const k = 'desk:' + address(req); if (await tooMany(k, 40)) throw new Rejected('Слишком много сообщений. Подождите немного'); await attempt(k);
  const r = await fromClient(token, { dialog, text, via: 'web' }); return NextResponse.json({ dialog: r.dialog, lines: await messages(token, r.dialog) });
})(req);
