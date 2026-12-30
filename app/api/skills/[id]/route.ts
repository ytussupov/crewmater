import { NextResponse } from 'next/server';
import { z } from 'zod';
import { Rejected } from '@/lib/machine';
import { api } from '@/lib/server';
import { dropSkill, editSkill } from '@/lib/skills';
import { skillSchema } from '@/lib/types';
type P = { id: string };
export const PATCH = api<P>(async (req, { params }) => {
  if (!await editSkill((await params).id, skillSchema.extend({ on: z.boolean() }).partial().parse(await req.json()))) throw new Rejected('Такого навыка нет');
  return NextResponse.json({ ok: true });
});
export const DELETE = api<P>(async (_req, { params }) => { if (!await dropSkill((await params).id)) throw new Rejected('Готовый навык можно только выключить'); return NextResponse.json({ ok: true }); });
