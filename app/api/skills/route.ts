import { NextResponse } from 'next/server';
import { api } from '@/lib/server';
import { saveSkill } from '@/lib/skills';
import { skillSchema } from '@/lib/types';
export const POST = api(async req => NextResponse.json(await saveSkill(skillSchema.parse(await req.json()))));
