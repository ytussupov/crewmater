import { NextResponse } from 'next/server';
import { z } from 'zod';
import { api } from '@/lib/server';
import { saveTable } from '@/lib/tables';
export const POST = api(async req => { const { name, text } = z.object({ name: z.string().max(200), text: z.string().max(2_000_000, 'Файл больше 2 МБ') }).parse(await req.json()); return NextResponse.json(await saveTable(name, text)); });
