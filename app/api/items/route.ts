import { NextResponse } from 'next/server';
import { addItems, itemSchema } from '@/lib/deals';
import { api } from '@/lib/server';
export const POST = api(async req => NextResponse.json((await addItems([itemSchema.parse(await req.json())]))[0]));
