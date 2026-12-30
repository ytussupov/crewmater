import { NextResponse } from 'next/server';
import { z } from 'zod';
import { cfg } from '@/lib/config';
import { saveDesk } from '@/lib/desk';
import { Rejected } from '@/lib/machine';
import { readPage } from '@/lib/providers/http';
import { api } from '@/lib/server';
import { applyPlan, EXAMPLE, planSchema, readPlan } from '@/lib/setup';
export const maxDuration = 60;
/** Reads and shows. Nothing is saved until a person has looked at it. */
export const POST = api(async req => {
  const b = z.object({ text: z.string().max(24_000).optional(), url: z.url({ protocol: /^https?$/ }).max(500).optional(), example: z.boolean().optional() }).parse(await req.json());
  if (b.example) { await applyPlan(EXAMPLE); await saveDesk({ on: true }); return NextResponse.json({ ok: true }); } if (!cfg.hasAi) throw new Rejected('ИИ ещё не подключён, заполните разделы вручную');
  let text = b.text?.trim() ?? ''; if (b.url) try { text = await readPage(b.url); } catch (e) { throw new Rejected((e as Error).message); } if (text.length < 20) throw new Rejected('Текста почти нет. Вставьте прайс или описание словами');
  return NextResponse.json(await readPlan(text));
});
export const PUT = api(async req => NextResponse.json(await applyPlan(planSchema.parse(await req.json()))));
