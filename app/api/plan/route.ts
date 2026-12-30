import { NextResponse } from 'next/server';
import { z } from 'zod';
import { order } from '@/lib/plans';
import { api } from '@/lib/server';
export const POST = api(async req => NextResponse.json(await order(z.object({ plan: z.enum(['start', 'pro']) }).parse(await req.json()).plan)));
