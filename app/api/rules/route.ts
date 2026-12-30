import { NextResponse } from 'next/server';
import { addRule, ruleSchema } from '@/lib/rules';
import { api } from '@/lib/server';
export const POST = api(async req => NextResponse.json(await addRule(ruleSchema.parse(await req.json()))));
