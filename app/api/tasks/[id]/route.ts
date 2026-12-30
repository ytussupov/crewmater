import { NextResponse } from 'next/server';
import { z } from 'zod';
import { post, work } from '@/lib/chat';
import { Rejected } from '@/lib/machine';
import { api, later } from '@/lib/server';
import { editTask, listTasks, removeTask } from '@/lib/tasks';
import { taskSchema } from '@/lib/types';

export const maxDuration = 300;
type P = { id: string };
export const DELETE = api<P>(async (_req, { params }) => NextResponse.json({ ok: await removeTask((await params).id) }));
export const PATCH = api<P>(async (req, { params }) => {
  const t = await editTask((await params).id, taskSchema.extend({ paused: z.boolean() }).partial().parse(await req.json())); if (!t) throw new Rejected('Такой задачи нет');
  return NextResponse.json(t);
});
/** Run now, without moving the schedule. */
export const POST = api<P>(async (_req, { params }) => {
  const id = (await params).id, t = (await listTasks()).find(x => x.id === id); if (!t) throw new Rejected('Такой задачи нет');
  await post(`${t.title}. ${t.instruction}`, 'schedule');
  later(work);
  return NextResponse.json({ ok: true });
});
