import { NextResponse } from 'next/server';
import { addDeal, newDeal } from '@/lib/deals';
import { api } from '@/lib/server';
export const POST = api(async req => NextResponse.json(await addDeal(newDeal.parse(await req.json()))));
