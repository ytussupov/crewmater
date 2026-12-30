import { NextResponse } from 'next/server';
import { api } from '@/lib/server';
import { addTask } from '@/lib/tasks';
import { taskSchema } from '@/lib/types';
export const POST = api(async req => NextResponse.json(await addTask(taskSchema.parse(await req.json()))));
