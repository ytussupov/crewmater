import { NextResponse } from 'next/server';
import { z } from 'zod';
import { cfg } from '@/lib/config';
import { Rejected } from '@/lib/machine';
import { voiceSample } from '@/lib/providers/tts';
import { api } from '@/lib/server';
import { langSchema, NARRATORS } from '@/lib/types';
export const maxDuration = 120;
export const POST = api(async req => {
  const { who, lang } = z.object({ who: z.enum(NARRATORS), lang: langSchema }).parse(await req.json());
  if (!cfg.gatewayToken) throw new Rejected('Живой голос работает только на сайте в Vercel');
  try { return NextResponse.json({ url: await voiceSample(who, lang) }); } catch (e) { throw new Rejected('Голос не записался. ' + (e as Error).message.slice(0, 200)); }
});
