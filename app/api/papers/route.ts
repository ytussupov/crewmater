import { NextResponse } from 'next/server';
import { z } from 'zod';
import { savePaper } from '@/lib/papers';
import { api } from '@/lib/server';
export const POST = api(async req => NextResponse.json(await savePaper(z.object({ title: z.string().trim().min(1).max(120), text: z.string().max(40_000) }).parse(await req.json()))));
