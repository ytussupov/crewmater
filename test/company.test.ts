import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'sc-co-')); process.env.APP_PASSWORD = 'owner-password'; process.env.ANTHROPIC_API_KEY = ''; process.env.AI_GATEWAY_API_KEY = 'gw'; delete process.env.TELEGRAM_BOT_TOKEN;
const U = await import('../lib/users.ts'), { as, OWNER } = await import('../lib/tenant.ts'), P = await import('../lib/plans.ts'), C = await import('../lib/company.ts'), D = await import('../lib/desk.ts'), W = await import('../lib/papers.ts'), T = await import('../lib/tables.ts'), { parse } = await import('../lib/md.ts'), { cfg } = await import('../lib/config.ts'), chat = await import('../lib/chat.ts');
type Ten = Awaited<ReturnType<typeof U.findUser>>; let n = 0;
const company = async () => { const u = await U.signUp(`c${++n}@x.kz`, 'длинный пароль'), t = () => U.findUser(u.id).then(x => U.asTenant(x as NonNullable<Ten>)); return { id: u.id, t, run: async <R,>(f: () => Promise<R>) => as(await t(), f) }; };
const real = globalThis.fetch; let calls: any[] = [], answers: any[] = [], tg: { method: string; body: any }[] = [];
/** A scripted model. Everything around it is the real code. */
before(() => { globalThis.fetch = (async (u: any, i: any) => { const url = String(u); if (url.includes('api.telegram.org')) { const method = url.split('/').pop()!; tg.push({ method, body: typeof i.body === 'string' ? JSON.parse(i.body) : {} }); return Response.json({ ok: true, result: method === 'getMe' ? { username: 'shop_bot', id: 5 } : {} }); } calls.push(JSON.parse(i.body)); const a = answers.shift(); if (a instanceof Error) return new Response('no', { status: 500 }); return Response.json({ content: Array.isArray(a) ? a : [{ type: 'tool_use', id: 'x', name: 'result', input: a }], stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 100 } }); }) as typeof fetch; });
const say = (answer: string, o: object = {}) => ({ answer, known: true, human: false, name: '', contact: '', need: '', ...o });
const shop = async () => { const c = await company(); const token = await c.run(async () => { await C.saveCompany({ name: 'Пекарня Нан', about: 'Печём хлеб и торты', contacts: '+7 701 000 00 00', hours: '9:00–20:00' }); await C.addFact({ title: 'Цены', text: 'Торт медовый 8500 ₸ за кг. Доставка 1500 ₸.', open: true }); await C.addFact({ title: 'Закупка', text: 'Себестоимость торта 3100 ₸', open: false }); return (await D.saveDesk({ on: true })).token; }); return { ...c, token }; };

test('клиенту отвечает только из открытых знаний, внутреннее не уходит в модель', async () => {
  const s = await shop(); calls = []; answers = [say('Медовый торт стоит 8500 ₸ за кг.')];
  const r = await D.fromClient(s.token, { dialog: '', text: 'Сколько стоит медовый торт?', via: 'web' }); assert.match(r.answer, /8500/); assert.ok(r.dialog);
  const sent = JSON.stringify(calls[0]); assert.ok(sent.includes('8500') && sent.includes('Пекарня Нан')); assert.ok(!sent.includes('3100')); assert.equal(calls[0].tools.length, 1); // the model can only answer
  const d = await s.run(() => D.listDialogs()); assert.equal(d.length, 1); assert.equal(d[0].last, 'Медовый торт стоит 8500 ₸ за кг.');
});
test('выдуманная цена не доходит до клиента', async () => {
  const s = await shop(); answers = [say('Сделаем скидку 50% и отдадим за 4000 ₸!')]; const r = await D.fromClient(s.token, { dialog: '', text: 'А дешевле?', via: 'web' });
  assert.ok(!/4000|50/.test(r.answer)); assert.match(r.answer, /уточн/i); const [row] = await s.run(() => D.listDialogs()); assert.deepEqual([row.need, row.human], [true, false]); // the boss is called, but Crew goes on talking
  answers = [say('Работаем 9:00–20:00.')]; assert.match((await D.fromClient(s.token, { dialog: r.dialog, text: 'А часы работы?', via: 'web' })).answer, /20:00/);
  answers = [say('Доставка 1 500 тенге, торт 8 500 ₸.')]; assert.match((await D.fromClient(s.token, { dialog: '', text: 'Доставка?', via: 'web' })).answer, /1 500/); // the same number written another way is fine
});
test('заявка: телефон сохраняется, даже если модель его пропустила или не ответила', async () => {
  const s = await shop(); answers = [say('Записала, спасибо!', { need: 'Торт на субботу' })]; const a = await D.fromClient(s.token, { dialog: '', text: 'Хочу торт, мой номер 8 701 222-33-44, Аида', via: 'web' });
  let l = await s.run(() => D.listLeads()); assert.equal(l.length, 1); assert.equal(l[0].contact, '+77012223344'); assert.equal(l[0].need, 'Торт на субботу');
  answers = [say('Хорошо!', { name: 'Аида', contact: '+7 701 222 33 44' })]; await D.fromClient(s.token, { dialog: a.dialog, text: 'Меня зовут Аида, +77012223344', via: 'web' }); l = await s.run(() => D.listLeads()); assert.equal(l.length, 1); assert.equal(l[0].name, 'Аида'); // one person, one lead
  answers = [new Error(), new Error(), new Error(), new Error()]; const b = await D.fromClient(s.token, { dialog: '', text: 'Перезвоните 87770001122', via: 'web' }); assert.match(b.answer, /передал/i); assert.equal((await s.run(() => D.listLeads())).length, 2); answers = [];
});
test('человек забирает диалог: Crew молчит, ответ человека доходит', async () => {
  const s = await shop(); answers = [say('Здравствуйте!')]; const a = await D.fromClient(s.token, { dialog: '', text: 'Привет', via: 'web' }); await s.run(() => D.takeOver(a.dialog, true)); await s.run(() => D.fromHuman(a.dialog, 'Это Марат, слушаю вас'));
  calls = []; const b = await D.fromClient(s.token, { dialog: a.dialog, text: 'Вы открыты?', via: 'web' }); assert.equal(b.answer, ''); assert.equal(calls.length, 0); const m = await D.messages(s.token, a.dialog); assert.deepEqual(m.map(x => x.who), ['client', 'kat', 'human', 'client']);
});
test('чужой диалог, чужая компания, выключенный приём и неверный адрес', async () => {
  const s = await shop(), o = await shop(); answers = [say('Да')]; const a = await D.fromClient(s.token, { dialog: '', text: 'Есть хлеб?', via: 'web' });
  assert.deepEqual(await D.messages(o.token, a.dialog), []); assert.equal((await o.run(() => D.listDialogs())).length, 0); await assert.rejects(o.run(() => D.fromHuman(a.dialog, 'x')), /не найден/); assert.equal(await D.openDesk('../users'), null); assert.equal(await D.openDesk('0'.repeat(16)), null);
  await s.run(() => D.saveDesk({ on: false })); await assert.rejects(D.fromClient(s.token, { dialog: '', text: 'Алло', via: 'web' }), /не отвечает/); await s.run(() => D.saveDesk({ on: true })); await U.setBlocked(s.id, true); assert.equal(await D.openDesk(s.token), null);
});
test('лимит ответов тарифа: ИИ останавливается, заявки продолжают приходить', async () => {
  const s = await shop(); await s.run(() => D.setUsed(P.PLANS.free.replies)); calls = []; const r = await D.fromClient(s.token, { dialog: '', text: 'Нужен торт, 87051112233', via: 'web' }); assert.equal(calls.length, 0); assert.match(r.answer, /передал/i); assert.equal((await s.run(() => D.listLeads())).length, 1);
});
test('бот компании: своё подтверждение, повторы, ответ человека уходит в Telegram', async () => {
  const s = await shop(); await s.run(() => D.connectBot('123456:' + 'C'.repeat(35), 'https://site.test')); const hook = tg.findLast(x => x.method === 'setWebhook')!.body; assert.equal(hook.url, `https://site.test/api/c/${s.token}/telegram`); assert.ok(!JSON.stringify(await s.run(() => D.getDesk())).includes('CCCC'));
  assert.equal(await D.botAllowed(s.token, 'wrong'), false); assert.equal(await D.botAllowed(s.token, hook.secret_token), true); tg = []; answers = [say('Да, до 20:00.')]; const up = { update_id: 9, message: { from: { id: 77 }, chat: { id: 77, type: 'private' }, text: 'Вы открыты?' } };
  await D.fromBot(s.token, up); await D.fromBot(s.token, up); assert.equal(tg.filter(x => x.method === 'sendMessage').length, 1); const [d] = await s.run(() => D.listDialogs()); assert.equal(d.via, 'telegram'); await s.run(() => D.fromHuman(d.id, 'Ждём вас')); assert.deepEqual([tg.at(-1)!.body.chat_id, tg.at(-1)!.body.text], ['77', 'Ждём вас']);
});
test('тариф: заказ, подтверждение только владельцем, продление, конец срока', async () => {
  const c = await company(); await assert.rejects(c.run(() => P.order('start')), /реквизит/i); await as(OWNER, () => P.setPay({ text: 'Kaspi, тестовые реквизиты', contact: '@owner' }));
  const o = await c.run(() => P.order('start')); assert.equal((await c.run(() => P.order('pro'))).id, o.id); // one open order, the latest choice
  assert.equal((await c.t()).plan, undefined); await assert.rejects(c.run(() => P.settle(o.id, true)), /владел/); const now = Date.now(); await as(OWNER, () => P.settle(o.id, true)); await assert.rejects(as(OWNER, () => P.settle(o.id, true)), /уже/);
  let t = await c.t(); assert.equal(t.plan, 'pro'); as(t, () => { assert.equal(cfg.guestVideos.perDay, P.PLANS.pro.videos); assert.equal(cfg.mine, P.PLANS.pro.monthUsd); }); const until = (await U.findUser(c.id))!.plan!.until; assert.ok(Math.abs(until - now - 30 * 864e5) < 5000);
  const again = await c.run(() => P.order('pro')); await as(OWNER, () => P.settle(again.id, true)); assert.equal((await U.findUser(c.id))!.plan!.until, until + 30 * 864e5);
  assert.equal(U.asTenant((await U.findUser(c.id))!, until + 31 * 864e5).plan, undefined); const r = await P.revenue(); assert.equal(r.total, 2 * P.PLANS.pro.kzt); assert.equal(r.paying, 1); assert.equal(await P.paidBudget(), P.PLANS.pro.monthUsd);
  const no = await c.run(() => P.order('start')); await as(OWNER, () => P.settle(no.id, false)); assert.equal((await c.t()).plan, 'pro');
});
test('цена тарифа покрывает его расход с запасом', () => { for (const p of [P.PLANS.start, P.PLANS.pro]) assert.ok(p.monthUsd * 550 < p.kzt * .4, p.name); });
test('документ: разбор, хранение, Word, чужой не виден', async () => {
  const md = '# КП\n\nЦена **8500 ₸**\n\n- хлеб\n- торт\n\n1. раз\n2. два\n\n| Товар | Цена |\n| --- | --- |\n| Торт | 8500 |'; const b = parse(md); assert.deepEqual(b.map(x => x.kind), ['h', 'p', 'ul', 'ol', 'table']); assert.equal((b[4] as any).rows.length, 2); assert.equal(parse('<script>alert(1)</script>')[0].kind, 'p');
  const c = await company(), o = await company(), p = await c.run(() => W.savePaper({ title: 'КП для «Нан»', text: md })); const f = await c.run(() => W.docx(p.id)); assert.equal(f.data.subarray(0, 2).toString(), 'PK'); assert.equal(await o.run(() => W.getPaper(p.id)), null); await c.run(() => W.savePaper({ id: p.id, title: 'КП 2', text: 'x' })); assert.equal((await c.run(() => W.listPapers())).length, 1); assert.equal(await c.run(() => W.dropPaper(p.id)), true);
});
test('таблица: считает код, а не модель', async () => {
  const csv = 'Дата;Товар;Сумма\r\n01.12.2026;"Торт; медовый";8 500,50\r\n02.12.2026;Хлеб;300\r\n03.12.2026;Хлеб;200\r\n'; const c = await company(), t = await c.run(() => T.saveTable('Продажи.csv', csv)); assert.deepEqual([t.columns, t.rows], [['Дата', 'Товар', 'Сумма'], 3]);
  const q = await c.run(() => T.query(t.id, { groupBy: 'Товар', measure: 'Сумма', how: 'sum' })); assert.deepEqual(q.rows, [['Торт; медовый', 8500.5], ['Хлеб', 500]]); assert.equal(q.total, 9000.5); assert.deepEqual((await c.run(() => T.query(t.id, { how: 'count', filter: { column: 'Товар', equals: 'хлеб' } }))).total, 2);
  assert.deepEqual((await c.run(() => T.query(t.id, { how: 'avg', measure: 'Сумма', filter: { column: 'Товар', equals: 'Хлеб' } }))).total, 250); await assert.rejects(c.run(() => T.query(t.id, { how: 'sum', measure: 'Нет' })), /колонк/); await assert.rejects(c.run(() => T.saveTable('a.csv', 'x')), /строк/);
  const big = await c.run(() => T.saveTable('b.csv', 'a,b\n' + '1,2\n'.repeat(10))); assert.equal(big.rows, 10);
});
test('Crew в чате: пишет документ, считает таблицу и помнит компанию', async () => {
  const c = await shop(); const t = await c.run(() => T.saveTable('Продажи.csv', 'Товар,Сумма\nТорт,8500\nХлеб,300')); calls = []; const use = (name: string, input: object) => ({ type: 'tool_use', id: name, name, input });
  answers = [[use('query_table', { id: t.id, how: 'sum', measure: 'Сумма' }), use('write_document', { title: 'Отчёт', text: '# Отчёт\n\nИтого 8800 ₸' }), use('approve_payment', {})], [{ type: 'text', text: 'Готово: отчёт в документах.' }]];
  await c.run(async () => { await chat.post('Сделай отчёт по продажам', 'web'); await chat.work(); }); assert.match(calls[0].system, /Пекарня Нан/); assert.match(calls[0].system, /3100/); // its own boss may know internal facts
  const res = JSON.stringify(calls[1].messages.at(-1)); assert.match(res, /8800/); assert.match(res, /Нет такого инструмента/); assert.equal((await c.run(() => W.listPapers()))[0].title, 'Отчёт'); const last = (await c.run(() => chat.getThread())).msgs.at(-1)!; assert.equal(last.papers?.length, 1);
});
test('удаление аккаунта закрывает и страницу для клиентов', async () => { const s = await shop(); await U.removeUser(s.id); assert.equal(await D.openDesk(s.token), null); globalThis.fetch = real; });
