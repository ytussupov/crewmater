import { after, NextResponse } from 'next/server';
import { apply, channels, createProject, run } from '@/lib/agent';
import { getBot, readCode, unlink, useCode, webhookSecret, whoIs } from '@/lib/bot';
import { post, work } from '@/lib/chat';
import { cfg, missingSetup } from '@/lib/config';
import { dialogOf, firstReply, fromHuman, setDeal } from '@/lib/desk';
import { sendDraft } from '@/lib/drafts';
import { duty } from '@/lib/duty';
import { forget, learn } from '@/lib/lessons';
import { same } from '@/lib/server';
import { PLANS, settle } from '@/lib/plans';
import { shareUrl, shareVideo } from '@/lib/share';
import { store } from '@/lib/store';
import { as, keep, tenant, type Tenant } from '@/lib/tenant';
import { tg } from '@/lib/telegram';
import { refreshTrends, savedTrends, trendTopic } from '@/lib/trends';

export const maxDuration = 300;
type From = { id: number };
type Message = { reply_to_message?: { message_id: number }; from?: From; chat: { id: number; type: string }; text?: string; caption?: string };
type Press = { id: string; from: From; data?: string; message?: { message_id: number; chat: { id: number; type: string } } };
type Update = { update_id: number; message?: Message; callback_query?: Press };
const say = (chat: number, text: string, buttons?: { text: string; callback_data: string }[][]) => tg('sendMessage', { chat_id: chat, text, link_preview_options: { is_disabled: true }, ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}) }).catch(e => console.error('telegram', (e as Error).message));
const nameOf = (t: Tenant) => t.owner ? 'владельца сайта' : t.email;
const hello = () => `Я ${cfg.agentName}, ваш ИИ-сотрудник. Напишите задачу обычными словами. Например: «Напиши коммерческое предложение для кафе», «Каждый понедельник проверяй цены конкурента» или «Сделай видео про то, почему мы откладываем важное».`;

export async function POST(req: Request) {
  const bot = missingSetup().length ? null : await getBot();
  if (!bot || !same(req.headers.get('x-telegram-bot-api-secret-token') ?? '', webhookSecret(bot.token))) return new Response('Forbidden', { status: 403 });
  const u = await req.json().catch(() => null) as Update | null; if (!u) return new Response('Bad request', { status: 400 });
  const ok = NextResponse.json({ ok: true }), m = u.message, q = u.callback_query, from = (q?.from ?? m?.from)?.id;
  if (!from || (m ?? q?.message)?.chat.type !== 'private') return ok; // in a group other people would see the answers
  // Linking comes first: it is open to people the bot does not know yet.
  const code = m && /^\/start ([A-Za-z0-9_-]{24})$/.exec(m.text ?? '')?.[1];
  if (code) {
    const t = await readCode(code);
    if (t) await say(from, `Подключить этот Telegram к аккаунту ${nameOf(t)}?\n\nПодтверждайте, только если вы сами открыли ссылку на сайте. Всё, что вы напишете боту, попадёт в этот аккаунт.`, [[{ text: 'Да, это мой аккаунт', callback_data: `link:${code}` }]]);
    else await say(from, 'Ссылка устарела. Откройте сайт и нажмите «Подключить мой Telegram» ещё раз.');
    return ok;
  }
  if (q?.data?.startsWith('link:')) {
    const t = await useCode(q.data.slice(5), String(from)); if (q.message) await tg('editMessageReplyMarkup', { chat_id: from, message_id: q.message.message_id }).catch(() => {});
    await tg('answerCallbackQuery', { callback_query_id: q.id, text: t ? 'Подключено' : 'Ссылка устарела' }).catch(() => {}); if (t) await say(from, 'Готово, мы на связи. ' + hello()); return ok;
  }
  const t = await whoIs(String(from));
  if (!t) { if (m) await say(from, `Я ещё не знаю, кто вы. Войдите на https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || new URL(req.url).host} и нажмите «Подключить мой Telegram»${cfg.password ? ' в разделе «Аккаунт»' : ''}.`); return ok; }
  return as(t, () => m ? message(m, from, u.update_id, ok) : press(q!, from, ok));
}

async function message(m: Message, from: number, id: number, ok: Response) {
  const text = (m.text ?? m.caption ?? '').trim();
  const client = m.reply_to_message ? await dialogOf(m.reply_to_message.message_id) : '';
  if (!text) await say(from, 'Пока я понимаю только текст.');
  else if (client && text[0] !== '/') { if (!await firstReply(id)) return ok; try { const g = await fromHuman(client, text, { keep: true }); await say(from, g ? `Отправил клиенту. Запомнить этот ответ, чтобы дальше отвечать самому?\n\nВопрос: ${g.q}` : 'Отправил клиенту.', g ? [[{ text: 'Запомнить', callback_data: `learn:${g.id}` }, { text: 'Не надо', callback_data: `skip:${g.id}` }]] : undefined); } catch (e) { await say(from, 'Не отправил: ' + (e as Error).message); } }
  else if (/^\/start\b/.test(text)) await say(from, 'Привет! ' + hello());
  else if (/^\/stop\b/.test(text)) { await unlink(tenant().uid); await say(from, 'Отключил этот Telegram. Вернуться можно через сайт.'); }
  else if (/^\/videos\b/.test(text)) { const l = await store().listProjects(8); await say(from, l.length ? l.map(p => `${p.status === 'error' ? 'Ошибка' : p.status === 'working' ? 'В работе' : p.state === 'READY' ? 'Готово' : 'Ждёт вас'}: ${p.script?.title ?? p.brief.topic}`).join('\n').slice(0, 4000) : 'Видео пока нет. Напишите тему, и я начну.'); }
  else if (/^\/ideas\b/.test(text)) { const { lang } = (await channels())[0], s = await savedTrends(lang), l = (s.stale ? await refreshTrends(lang) : s.list).slice(0, 5); await say(from, l.length ? 'Сегодня об этом много читают:\n\n' + l.map((t, i) => `${i + 1}. ${t.title}. ${t.about}`).join('\n\n') + '\n\nНажмите на тему, и я сделаю черновик по источнику.' : 'Свежих тем сейчас нет. Напишите свою, и я начну.', l.length ? l.map(t => [{ text: t.title.slice(0, 50), callback_data: `idea:${t.id}` }]) : undefined); }
  else if (await post(text, 'telegram', id)) after(keep(async () => { await tg('sendChatAction', { chat_id: from, action: 'typing' }).catch(() => {}); await work().catch(e => console.error('telegram chat', e)); }));
  return ok;
}
async function press(q: Press, from: number, ok: Response) {
  const [act, id, arg] = (q.data ?? '').split(':'); let text = '';
  try {
    if (!/^[\w-]{1,40}$/.test(id ?? '')) throw new Error('Кнопка устарела');
    if (act === 'ok') { await apply(id, { type: 'APPROVE', hash: arg }); text = 'Принято, собираю финал'; }
    else if (act === 'hook' && /^[0-2]$/.test(arg)) { await apply(id, { type: 'PICK_HOOK', index: +arg }); text = 'Меняю хук, пришлю новый черновик'; }
    else if (act === 'retry') { await apply(id, { type: 'RETRY' }); text = 'Пробую ещё раз'; }
    else if (act === 'paid' || act === 'unpaid') { const o = await settle(id, act === 'paid'); text = act === 'paid' ? `Тариф «${PLANS[o.plan].name}» включён для ${o.email}` : 'Заказ отклонён'; if (q.message) await tg('editMessageReplyMarkup', { chat_id: from, message_id: q.message.message_id }).catch(() => {}); await tg('answerCallbackQuery', { callback_query_id: q.id, text: text.slice(0, 190), show_alert: true }).catch(() => {}); return ok; }
    else if (act === 'learn' || act === 'skip' || act === 'draft' || act === 'dealok' || act === 'dealno') { if (act === 'dealok' || act === 'dealno') await setDeal(id, act === 'dealok' ? 'ok' : 'cancel'); else if (act === 'draft') await sendDraft(id); else if (act === 'learn') { await learn(id); after(keep(() => duty().catch(e => console.error('duty', (e as Error).message)))); } else await forget(id); if (q.message) await tg('editMessageReplyMarkup', { chat_id: from, message_id: q.message.message_id }).catch(() => {}); await tg('answerCallbackQuery', { callback_query_id: q.id, text: act === 'dealok' ? 'Подтвердил, клиент узнает' : act === 'dealno' ? 'Отклонил, клиент узнает' : act === 'draft' ? 'Отправил клиенту' : act === 'learn' ? 'Запомнил, дальше отвечу сам' : 'Хорошо, не запоминаю' }).catch(() => {}); return ok; }
    else if (act === 'share') { const url = shareUrl(await shareVideo(id)); await say(from, `Ссылка открыта, видео увидят все, у кого она есть:\n${url}\n\nЗакрыть доступ можно на сайте, на странице видео.`); await tg('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {}); return ok; }
    else if (act === 'idea') { const { list } = await savedTrends((await channels())[0].lang), t = list.find(x => x.id === id); if (!t) throw new Error('Эта тема уже ушла. Отправьте /ideas ещё раз'); const p = await createProject({ channelId: tenant().uid, topic: trendTopic(t), url: t.url, lang: (await channels())[0].lang, seconds: 30 }); await tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Взял в работу' }).catch(() => {}); await say(from, `Делаю видео «${t.title}». Черновик пришлю сюда.`); after(keep(() => run(p.id).catch(e => console.error('run', p.id, e)))); return ok; }
    else throw new Error('Кнопка устарела');
    if (q.message) await tg('editMessageReplyMarkup', { chat_id: from, message_id: q.message.message_id }).catch(() => {});
    after(keep(() => run(id).catch(e => console.error('run', id, e))));
  } catch (e) { text = (e as Error).message; }
  await tg('answerCallbackQuery', { callback_query_id: q.id, text: text.slice(0, 190), show_alert: act === 'ok' }).catch(() => {});
  return ok;
}
