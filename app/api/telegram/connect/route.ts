import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getBot, saveBot, webhookSecret } from '@/lib/bot';
import { cfg } from '@/lib/config';
import { Rejected } from '@/lib/machine';
import { api } from '@/lib/server';
import { tg } from '@/lib/telegram';

const schema = z.object({ token: z.string().trim().regex(/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/, 'Это не похоже на токен. Скопируйте его из ответа @BotFather целиком').optional() });
/** Checks the token with Telegram, points the bot at this site and only then saves it. */
export const POST = api(async req => {
  const old = await getBot(), token = schema.parse(await req.json()).token ?? old?.token; if (!token) throw new Rejected('Вставьте токен бота');
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || new URL(req.url).host;
  if (/^(localhost|127\.|\[)/.test(host)) throw new Rejected('Telegram можно подключить только на сайте с https, не на localhost');
  try {
    const { username } = await tg<{ username: string }>('getMe', {}, token);
    await saveBot({ token, username }); // before the webhook: the first message must already find its bot
    try { await tg('setWebhook', { url: `https://${host}/api/telegram`, secret_token: webhookSecret(token), allowed_updates: ['message', 'callback_query'], drop_pending_updates: true }, token); }
    catch (e) { await saveBot(old && old.token !== cfg.telegramToken ? old : null); throw e; }
    if (old && old.token !== token) await tg('deleteWebhook', {}, old.token).catch(() => {});
    await tg('setMyCommands', { commands: [{ command: 'start', description: 'Что умеет бот' }, { command: 'ideas', description: 'Свежие темы дня' }, { command: 'videos', description: 'Последние видео' }, { command: 'stop', description: 'Отключить этот Telegram' }] }, token).catch(() => {});
    return NextResponse.json({ username });
  } catch (e) { throw new Rejected((e as Error).message === 'Telegram: Unauthorized' || /Not Found/.test((e as Error).message) ? 'Telegram не принял токен. Скопируйте его ещё раз' : (e as Error).message); }
}, 'owner');
