import { after, NextResponse } from 'next/server';
import { run, runnable } from '@/lib/agent';
import { dueBrief } from '@/lib/brief';
import { beat, duty } from '@/lib/duty';
import { chatRunnable, getThread, speak, wakeDue, work } from '@/lib/chat';
import { cfg, missingSetup } from '@/lib/config';
import { same } from '@/lib/server';
import { firstIn, store } from '@/lib/store';
import { refreshTrends } from '@/lib/trends';
import { sendText, telegramOn } from '@/lib/telegram';
import { OWNER } from '@/lib/tenant';
import { forEveryone } from '@/lib/users';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/** The agent's alarm clock: starts due tasks and continues interrupted work. Safe to call as often as you like. */
export async function GET(req: Request) {
  if (missingSetup().length) return new Response('Not ready', { status: 503 });
  // With the secret it runs at any time. Without it anyone may knock, but only one knock in four minutes does anything.
  if ((!cfg.cronSecret || !same(req.headers.get('authorization') ?? '', `Bearer ${cfg.cronSecret}`)) && !await firstIn('cron', 4 * 6e4)) return NextResponse.json({ started: 0 });
  await beat(); await refreshTrends('ru');
  let started = 0;
  await forEveryone(async () => { started += await wakeDue(); }, OWNER);
  await forEveryone(async () => { const text = await dueBrief(); if (!text) return; await speak(text); if (await telegramOn()) await sendText(text); }, OWNER);
  after(async () => {
    const until = Date.now() + 240_000, left = () => until - Date.now();
    await forEveryone(async () => { if (left() > 60_000) await duty(Date.now(), 40_000); }, OWNER); // customers first
    await forEveryone(async () => {
      if (left() > 20_000 && chatRunnable(await getThread())) await work(left());
      for (const p of (await store().listProjects(30)).filter(runnable)) if (left() > 20_000) await run(p.id, left());
    }, OWNER);
  });
  return NextResponse.json({ started });
}
