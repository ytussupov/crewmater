import { NextResponse } from 'next/server';
import { z } from 'zod';
import { addFact, companySchema, factSchema, saveCompany } from '@/lib/company';
import { Rejected } from '@/lib/machine';
import { readPage } from '@/lib/providers/http';
import { api } from '@/lib/server';
export const PATCH = api(async req => { await saveCompany(companySchema.parse(await req.json())); return NextResponse.json({ ok: true }); });
/** A record typed by hand, or the text of the company's own page. */
export const POST = api(async req => {
  const b = await req.json(), u = z.object({ url: z.url({ protocol: /^https?$/ }).max(500) }).safeParse(b); if (!u.success) return NextResponse.json(await addFact(factSchema.parse(b)));
  let text = ''; try { text = await readPage(u.data.url); } catch (e) { throw new Rejected((e as Error).message); } if (text.length < 80) throw new Rejected('На странице почти нет текста. Скопируйте его вручную');
  return NextResponse.json(await addFact({ title: 'Со страницы ' + new URL(u.data.url).hostname, text: text.slice(0, 4000), open: true }));
});
