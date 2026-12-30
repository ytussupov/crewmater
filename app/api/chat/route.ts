import { NextResponse } from 'next/server';
import { z } from 'zod';
import { post, work } from '@/lib/chat';
import { api, later } from '@/lib/server';

export const maxDuration = 300;
export const POST = api(async req => {
  const { text } = z.object({ text: z.string().trim().min(1, 'Напишите сообщение').max(3000) }).parse(await req.json());
  await post(text, 'web');
  later(work);
  return NextResponse.json({ ok: true });
});
