import { NextResponse } from 'next/server';
import { z } from 'zod';
import { setDeal } from '@/lib/desk';
import { api } from '@/lib/server';
export const PATCH = api<{ id: string }>(async (req, { params }) => NextResponse.json({ sent: (await setDeal((await params).id, z.object({ status: z.enum(['ok', 'ready', 'done', 'cancel']) }).parse(await req.json()).status)).sent }));
