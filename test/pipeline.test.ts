import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

process.env.SHADOWCUT_TEST_OWNER = '1';
process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'sc-test-'));
for (const k of ['ANTHROPIC_API_KEY', 'FAL_KEY', 'ELEVENLABS_API_KEY', 'PEXELS_API_KEY', 'SUPABASE_URL', 'VERCEL']) delete process.env[k];
const { apply, channels, createProject, run } = await import('../lib/agent.ts');
const { book, quote } = await import('../lib/cost.ts');
const { store } = await import('../lib/store.ts');
const { next, Rejected } = await import('../lib/machine.ts');
const { readPage } = await import('../lib/providers/http.ts');
const get = async (id: string) => (await store().getProject(id))!.project;
let id = '';
const look = async (l: 'photo' | 'story') => { const [c] = await channels(); await store().putChannel({ ...c, look: l }); };
await look('photo'); // the older picture style; animated scenes have their own tests below

test('brief to draft without any spending', async () => {
  const [ch] = await channels();
  id = (await createProject({ channelId: ch.id, topic: 'Привычки', lang: 'ru', seconds: 30 })).id;
  await Promise.all([run(id), run(id)]); // two workers at once: only one may work
  const p = await get(id);
  assert.equal(p.error, undefined);
  assert.deepEqual([p.state, p.status], ['DRAFT_PREVIEW', 'waiting']);
  assert.ok(p.out.draft && await store().hasFile(p.out.draft));
  assert.equal(p.scenes.filter(s => s.type === 'ai_video_hook').length, 1);
  assert.equal(await store().monthSpend(), 0);
});

test('editing one line renders one scene', async () => {
  const a = await get(id);
  await apply(id, { type: 'EDIT_TEXT', sceneId: a.scenes[2].id, text: 'И ты обещаешь себе начать завтра.' });
  await run(id);
  const b = await get(id);
  assert.deepEqual(b.scenes.map((s, i) => s.clip.draft !== a.scenes[i].clip.draft), a.scenes.map((_, i) => i === 2));
  assert.notEqual(a.out.draft, b.out.draft);
  assert.match((await channels())[0].lessons.at(-1)!, /Автор исправил/);
});

test('approval must match what was shown', async () => {
  await assert.rejects(apply(id, { type: 'APPROVE', hash: 'old' }), Rejected);
  const p = await get(id), q = await quote(p, (await channels())[0]);
  assert.throws(() => next(p, { type: 'FINAL_OK' }), Rejected);
  await apply(id, { type: 'APPROVE', hash: q.hash });
  await assert.rejects(apply(id, { type: 'EDIT_TEXT', sceneId: p.scenes[0].id, text: 'x' }), Rejected);
  await run(id);
  const f = await get(id);
  assert.equal(f.error, undefined);
  assert.equal(f.state, 'READY');
  for (const k of [f.out.final, f.out.cover, f.out.srt]) assert.ok(await store().hasFile(k!));
  writeFileSync('/tmp/final.json', JSON.stringify({ dir: process.env.DATA_DIR, out: f.out, scenes: f.scenes.length }));
});

test('budget limits hold, even in parallel', async () => {
  process.env.MONTHLY_BUDGET_USD = '1'; process.env.PER_VIDEO_MAX_USD = '0.5';
  await assert.rejects(book('a', 'k0', 'x', 0.6), /Лимит на одно видео/);
  const r = await Promise.allSettled(['b', 'c', 'd', 'e'].map(x => book(x, 'k' + x, 'x', 0.4)));
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 2);
});

test('paid hook is never bought twice', async () => {
  process.env.FAL_KEY = 'test'; process.env.MONTHLY_BUDGET_USD = '50';
  const { makeHook } = await import('../lib/providers/visual.ts'), { hookKey } = await import('../lib/cost.ts');
  const s = (await get(id)).scenes[0], real = globalThis.fetch; let submits = 0, polls = 0;
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    if (init?.method === 'POST') { submits++; return Response.json({ request_id: 'r', status_url: 'https://q/status', response_url: 'https://q/response' }); }
    if (url.endsWith('/status')) return Response.json({ status: ++polls > 1 ? 'COMPLETED' : 'IN_PROGRESS' });
    if (url.endsWith('/response')) return Response.json({ video: { url: 'https://q/v.mp4' } });
    return new Response(new Uint8Array(1000));
  }) as typeof fetch;
  try {
    assert.equal(await makeHook(s, 'h', Date.now() + 100), null); // function ran out of time
    assert.equal(await makeHook(s, 'h', Date.now() + 9000), hookKey(s)); // next run picks it up
    assert.equal(await makeHook(s, 'h', Date.now() + 9000), hookKey(s));
  } finally { globalThis.fetch = real; delete process.env.FAL_KEY; }
  assert.equal(submits, 1);
  assert.equal((await store().getSpend(hookKey(s)))!.usd, 0.24);
});

test('links to internal addresses are refused', async () => {
  for (const u of ['http://127.0.0.1/', 'http://169.254.169.254/latest', 'http://[::1]/', 'http://localhost/', 'http://10.0.0.1/', 'http://[::ffff:127.0.0.1]/', 'http://2130706433/']) await assert.rejects(readPage(u), /открыть нельзя/);
  await assert.rejects(readPage('http://user:pw@example.com/'), /обычной веб-страницей/);
});

test('sessions expire, cannot be forged, and guessing locks only the guesser', async () => {
  process.env.APP_PASSWORD = 'one'; const s = await import('../lib/session.ts'), v = s.newSession(), now = Date.now();
  assert.deepEqual(s.readSession(v), { uid: 'main', v: 0 }); assert.equal(s.readSession(v, now + 31 * 864e5), null);
  const g = s.newSession('u0123456789', 3); assert.deepEqual(s.readSession(g), { uid: 'u0123456789', v: 3 });
  for (const bad of [g.replace('u0123456789', 'main'), g.replace('.3.', '.4.'), g.replace(/\d{13}/, String(now + 900 * 864e5)), '']) assert.equal(s.readSession(bad), null);
  process.env.APP_PASSWORD = 'two'; assert.equal(s.readSession(v), null);
  await Promise.all(Array.from({ length: 9 }, () => s.attempt('a'))); assert.equal(await s.tooMany('a', 10), false);
  await s.attempt('a'); assert.equal(await s.tooMany('a', 10), true); assert.equal(await s.tooMany('b', 10), false); assert.equal(await s.tooMany('a', 10, Date.now() + 16 * 6e4), false);
  delete process.env.APP_PASSWORD;
});

test('downloads stop at the size limit', async () => {
  const { readCapped } = await import('../lib/providers/http.ts');
  assert.equal((await readCapped(new Response(new Uint8Array(100)), 100)).length, 100);
  await assert.rejects(readCapped(new Response(new Uint8Array(101)), 100), /слишком большой/);
});

test('full paid path: exact money, real captions, retry after a voice failure is free', async () => {
  Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-ant-a', FAL_KEY: 'f', ELEVENLABS_API_KEY: 'e', ELEVENLABS_VOICE_ID: 'v1', MONTHLY_BUDGET_USD: '50', PER_VIDEO_MAX_USD: '0.8' });
  const { ffmpeg, withDir } = await import('../lib/media/ffmpeg.ts');
  const [mp3, jpg, mp4] = await withDir(async d => {
    await ffmpeg(['-f', 'lavfi', '-i', 'sine=200:duration=2', 'a.mp3'], d.path);
    await ffmpeg(['-f', 'lavfi', '-i', 'color=red:s=1280x720', '-frames:v', '1', '-update', '1', 'a.jpg'], d.path);
    await ffmpeg(['-f', 'lavfi', '-i', 'testsrc=s=640x360:r=25:d=6', '-pix_fmt', 'yuv420p', 'a.mp4'], d.path);
    return Promise.all(['a.mp3', 'a.jpg', 'a.mp4'].map(n => d.read(n)));
  });
  const real = globalThis.fetch, n = { llm: 0, flux: 0, hook: 0, voice: 0 }; let failVoice = true;
  const lines = ['Первая мысль тут.', 'Вторая мысль тут.', 'А что думаешь ты?'];
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u), body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.includes('anthropic')) {
      n.llm++; const story = 'scenes' in body.tools[0].input_schema.properties;
      // the first script breaks the channel's stop-word list and must be sent back
      const title = n.llm === 1 ? 'Гарантированно успех' : 'Проверка';
      const input = story ? { scenes: Array.from({ length: 4 }, (_, i) => ({ type: 'ai_video_hook', prompt: 'a lamp ' + i, stockQuery: '', card: '', shadow: 'city' })) } : { title, hooks: [1, 2, 3].map(i => ({ angle: 'a' + i, text: `Хук номер ${i}.` })), recommended: 1, lines, stopWords: [], titles: ['t'], description: 'd', hashtags: ['h'] };
      return Response.json({ content: [{ type: 'tool_use', input }], usage: { input_tokens: 1000, output_tokens: 1000 } });
    }
    if (url.includes('flux')) { n.flux++; return Response.json({ images: [{ url: 'https://x/a.jpg' }] }); }
    if (url.startsWith('https://queue.fal.run')) { n.hook++; assert.equal(body.duration, 6); assert.match(body.image_url, /^data:image\/jpeg/); return Response.json({ request_id: 'r', status_url: 'https://q2/status', response_url: 'https://q2/response' }); }
    if (url.endsWith('/status')) return Response.json({ status: 'COMPLETED' });
    if (url.endsWith('/response')) return Response.json({ video: { url: 'https://x/a.mp4' } });
    if (url.includes('elevenlabs')) {
      if (++n.voice === 3 && failVoice) return new Response('quota', { status: 401 });
      const c = [...body.text as string]; return Response.json({ audio_base64: mp3.toString('base64'), alignment: { characters: c, character_start_times_seconds: c.map((_, i) => i * .1), character_end_times_seconds: c.map((_, i) => i * .1 + .1) } });
    }
    return new Response(new Uint8Array(url.endsWith('.mp4') ? mp4 : jpg));
  }) as typeof fetch;
  try {
    const pid = (await createProject({ channelId: 'main', topic: 'тест', lang: 'ru', seconds: 15 })).id; await run(pid);
    let p = await get(pid); assert.equal(p.error, undefined); assert.equal(p.status, 'waiting');
    assert.deepEqual([n.llm, n.flux, n.hook, n.voice], [3, 4, 0, 0]); // nothing expensive before approval
    assert.deepEqual(p.scenes.map(s => s.type), ['ai_video_hook', 'static_image_zoom', 'static_image_zoom', 'static_image_zoom']);
    const q = await quote(p, (await channels())[0]), chars = p.scenes.reduce((a, s) => a + s.text.length, 0);
    assert.ok(Math.abs(q.usd - (.24 + chars * .00008)) < 1e-9);
    await apply(pid, { type: 'APPROVE', hash: q.hash }); await run(pid);
    p = await get(pid); assert.equal(p.status, 'error'); assert.equal(n.hook, 0);
    failVoice = false; await apply(pid, { type: 'RETRY' }); await run(pid);
    p = await get(pid); assert.equal(p.error, undefined); assert.equal(p.state, 'READY');
    assert.deepEqual([n.hook, n.voice], [1, 5]); // 4 lines + the refused one
    assert.deepEqual(p.scenes[0].voice.final!.words[1], { w: 'номер', s: .4, e: .9 });
    assert.ok(Math.abs(await store().projectSpend(pid) - (q.usd + 4 * .003 + 3 * .0006)) < 1e-6);
  } finally { globalThis.fetch = real; }
});

test('coworker: plain words become tool calls, but it cannot approve spending', async () => {
  Object.assign(process.env, { TELEGRAM_BOT_TOKEN: '1:x', TELEGRAM_OWNER_ID: '42' }); delete process.env.FAL_KEY; delete process.env.ELEVENLABS_API_KEY;
  const chat = await import('../lib/chat.ts'), { listTasks } = await import('../lib/tasks.ts');
  assert.ok(!Object.keys(chat.TOOLS).some(k => /^approve|final|render/.test(k)));
  const p = (await store().listProjects()).find(x => x.state === 'READY')!; await apply(p.id, { type: 'REOPEN' });
  const real = globalThis.fetch, sent: string[] = []; let turn = 0;
  const use = (name: string, input: object, id = name) => ({ type: 'tool_use', id, name, input });
  const script = [
    [use('get_video', { id: p.id })],
    [use('edit_scene_text', { id: p.id, scene: 2, text: 'Новая вторая реплика.' }), use('edit_scene_text', { id: p.id, scene: 3, text: 'Новая третья реплика.' }), use('remember', { fact: 'Автор любит короткие фразы' }), use('approve_final', { id: p.id }), use('schedule_task', { title: 'Утро', instruction: 'Придумай тему и сделай черновик', days: [1, 2, 3, 4, 5], time: '09:00' })],
    [{ type: 'text', text: 'Исправил две сцены.' }],
  ];
  const seen: { messages: { content: unknown }[] }[] = [];
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    if (url.includes('api.telegram.org')) { sent.push(url.split('/').pop()!); return Response.json({ ok: true, result: {} }); }
    seen.push(JSON.parse(String(init!.body)));
    return Response.json({ content: script[turn++], stop_reason: 'x', usage: { input_tokens: 100, output_tokens: 50 } });
  }) as typeof fetch;
  try {
    assert.equal(await chat.post('сделай 2 и 3 сцену проще', 'telegram', 7), true);
    assert.equal(await chat.post('сделай 2 и 3 сцену проще', 'telegram', 7), false); // Telegram repeated it
    await Promise.all([chat.work(), chat.work()]);
  } finally { globalThis.fetch = real; }
  const t = await chat.getThread(), q = await get(p.id);
  assert.equal(t.msgs.length, 2); assert.equal(t.msgs[1].text, 'Исправил две сцены.'); assert.equal(turn, 3);
  assert.match(JSON.stringify(seen[2].messages.at(-1)), /Нет такого инструмента/);
  assert.deepEqual(q.scenes.slice(1, 3).map(s => s.text), ['Новая вторая реплика.', 'Новая третья реплика.']);
  assert.deepEqual([q.state, q.status], ['DRAFT_PREVIEW', 'waiting']);
  assert.ok((await channels())[0].lessons.includes('Автор любит короткие фразы'));
  assert.equal((await listTasks()).length, 1);
  assert.deepEqual(sent, ['sendMessage', 'sendVideo']); // the reply, then the new draft with buttons
});

test('schedule: right local time, and one run per due date', async () => {
  const { nextRun, takeDue, listTasks } = await import('../lib/tasks.ts');
  const thu = Date.parse('2026-12-24T11:30:00Z'); // 16:30 in Almaty
  assert.equal(new Date(nextRun([1, 2, 3, 4, 5], '09:00', thu, 'Asia/Almaty')).toISOString(), '2026-12-25T04:00:00.000Z');
  assert.equal(new Date(nextRun([1], '09:00', thu, 'Asia/Almaty')).toISOString(), '2026-12-28T04:00:00.000Z');
  assert.equal(new Date(nextRun([4], '16:30', thu, 'Asia/Almaty')).toISOString(), '2026-12-31T11:30:00.000Z');
  assert.equal(new Date(nextRun([0], '09:00', Date.parse('2027-03-13T20:00:00Z'), 'America/New_York')).toISOString(), '2027-03-14T13:00:00.000Z'); // clocks change that night
  const at = (await listTasks())[0].nextAt, r = await Promise.all([takeDue(at), takeDue(at), takeDue(at)]);
  assert.equal(r.flat().length, 1);
});

test('without an Anthropic key the AI goes through Vercel, and a busy model is replaced by the next one', async () => {
  const { cfg } = await import('../lib/config.ts'), { ask } = await import('../lib/providers/messages.ts');
  const real = globalThis.fetch, seen: string[] = [], RC = Symbol.for('@vercel/request-context'), g = globalThis as Record<symbol, unknown>;
  process.env.ANTHROPIC_API_KEY = 'sk-apx-reseller'; assert.equal(cfg.hasAi, false);
  process.env.VERCEL = '1'; g[RC] = { get: () => ({ headers: { 'x-vercel-oidc-token': 'tok' } }) }; assert.equal(cfg.hasAi, true);
  delete g[RC]; // background work after the answer still has the token
  let status = 429;
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const m = JSON.parse(String(init!.body)).model; seen.push(m); assert.match(String(u), /^https:\/\/ai-gateway\.vercel\.sh\/v1\/messages$/);
    assert.equal((init!.headers as Record<string, string>).authorization, 'Bearer tok'); assert.ok(!JSON.stringify(init).includes('apx'));
    return status !== 429 || m.startsWith('openai') ? new Response('no', { status }) : Response.json({ content: [{ type: 'text', text: 'ок' }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 1000 } });
  }) as typeof fetch;
  const o = { spendId: 'gw', label: 't', chars: 10, body: { max_tokens: 100, messages: [] } };
  try {
    assert.equal((await ask({ ...o, key: 'gw1' })).content[0].text, 'ок');
    assert.deepEqual(seen, ['openai/gpt-4.1-mini', 'openai/gpt-4.1-mini', 'google/gemini-2.5-flash']);
    assert.ok(Math.abs(await store().projectSpend('gw') - .0028) < 1e-9);
    status = 402; await assert.rejects(ask({ ...o, key: 'gw2' }), /кредиты/);
  } finally { globalThis.fetch = real; delete process.env.VERCEL; process.env.ANTHROPIC_API_KEY = 'sk-ant-a'; }
});

test('skills and paused tasks: switched-off things stay off', async () => {
  const { listSkills, saveSkill, editSkill, dropSkill, skillText } = await import('../lib/skills.ts'), { editTask, listTasks, takeDue } = await import('../lib/tasks.ts');
  assert.match(await skillText(), /Проверка фактов/); await editSkill('facts', { on: false, text: 'подмена' }); assert.doesNotMatch(await skillText(), /Проверка фактов|подмена/);
  const s = await saveSkill({ name: 'Коротко', text: 'Не больше пяти сцен' }); assert.match(await skillText(), /пяти сцен/);
  assert.equal(await dropSkill('facts'), false); assert.equal(await dropSkill(s.id), true); assert.equal((await listSkills()).length, 6);
  const t = (await listTasks())[0], late = t.nextAt + 1;
  await editTask(t.id, { paused: true }); assert.equal((await takeDue(late)).length, 0);
  assert.ok((await editTask(t.id, { paused: false }))!.nextAt > Date.now()); assert.equal((await takeDue(late)).length, 1);
  const rows = await store().spendRows(); assert.ok(Math.abs(rows.reduce((a, r) => a + r.usd, 0) - await store().monthSpend()) < 1e-9);
});

test('accounts: people see only their own things and cannot spend the owner\'s money', async () => {
  const U = await import('../lib/users.ts'), { as, tenant } = await import('../lib/tenant.ts'), { cfg } = await import('../lib/config.ts'), { rawStore } = await import('../lib/store.ts'), chat = await import('../lib/chat.ts'), { listTasks } = await import('../lib/tasks.ts'), { removeProject } = await import('../lib/agent.ts');
  const [a, b] = await Promise.all([U.signUp('a@x.kz', 'длинный пароль'), U.signUp('b@x.kz', 'другой пароль 1')]), A = U.asTenant(a), B = U.asTenant(b);
  await assert.rejects(U.signUp('a@x.kz', 'длинный пароль'), /уже есть/);
  assert.equal((await U.checkPassword('a@x.kz', 'длинный пароль'))!.id, a.id); assert.equal(await U.checkPassword('a@x.kz', 'нет'), null); assert.equal(await U.checkPassword('no@x.kz', 'нет'), null);
  Object.assign(process.env, { FAL_KEY: 'f', ELEVENLABS_API_KEY: 'e', MONTHLY_BUDGET_USD: '50', GUEST_VIDEOS_PER_DAY: '2' }); const key = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = 'sk-ant-a';
  assert.equal(cfg.falKey, 'f'); as(A, () => assert.deepEqual([cfg.falKey, cfg.elevenKey, cfg.anthropicKey, cfg.webSearch], ['', '', '', false]));
  const mine = (await store().listProjects())[0].id;
  const pid = await as(A, async () => {
    assert.deepEqual([await store().getProject(mine), (await store().listProjects()).length, (await chat.getThread()).msgs.length, (await listTasks()).length], [null, 0, 0, 0]);
    await assert.rejects(createProject({ channelId: 'main', topic: 'x', lang: 'ru', seconds: 15 }), /Чужой/);
    const [ch] = await channels(); assert.equal(ch.id, a.id);
    const p = await createProject({ channelId: ch.id, topic: 'Привычки', lang: 'ru', seconds: 15 }); await run(p.id);
    const r = await get(p.id); assert.equal(r.error, undefined); assert.equal(r.state, 'DRAFT_PREVIEW'); assert.match(p.id, new RegExp('^' + a.id));
    assert.ok(await rawStore().hasFile(`u/${a.id}/${r.out.draft}`));
    await createProject({ channelId: ch.id, topic: 'Вторая', lang: 'ru', seconds: 15 }); await assert.rejects(createProject({ channelId: ch.id, topic: 'Третья', lang: 'ru', seconds: 15 }), /За сутки/);
    await assert.rejects(book(a.id + '-chat', 'g1', 'x', .13), /на сегодня/); await book(a.id + '-chat', 'g2', 'x', .04);
    process.env.GUEST_MONTHLY_USD = '0.05'; await assert.rejects(book(a.id + '-zz', 'g3', 'x', .02), /на этот месяц/); assert.ok(Math.abs(await store().monthSpend() - .04) < 1e-9);
    return p.id;
  });
  await as(B, async () => { assert.equal(await store().getProject(pid), null); await assert.rejects(run(pid)); await assert.rejects(apply(pid, { type: 'RETRY' }), Rejected); await assert.rejects(removeProject(pid), /не найдено/); assert.equal(await store().monthSpend(), 0); });
  assert.equal(await store().getProject(pid), null); assert.equal((await store().listProjects()).some(p => p.id === pid), false); // the owner's own list stays clean too
  const t = (await U.resetLink(b.id))!; await U.useReset(t, 'новый пароль 22'); await assert.rejects(U.useReset(t, 'ещё один пароль'), /устарела/); assert.ok(await U.checkPassword('b@x.kz', 'новый пароль 22')); assert.equal((await U.findUser(b.id))!.v, 2);
  await U.setBlocked(b.id, true); assert.equal(await U.checkPassword('b@x.kz', 'новый пароль 22'), null);
  await U.removeUser(a.id); assert.equal(await rawStore().getProject(pid), null); assert.equal(await rawStore().getChannel(a.id), null); assert.equal((await rawStore().listProjects(500, a.id)).length, 0); assert.ok(await store().getProject(mine));
  await U.setOpen(false); await assert.rejects(U.signUp('c@x.kz', 'длинный пароль'), /закрыта/);
  const env = process.env.SHADOWCUT_TEST_OWNER; delete process.env.SHADOWCUT_TEST_OWNER; assert.throws(() => tenant()); assert.throws(() => store()); process.env.SHADOWCUT_TEST_OWNER = env; if (key) process.env.ANTHROPIC_API_KEY = key;
});

test('telegram: the token is stored encrypted, a link works once and only for its own account', async () => {
  const B = await import('../lib/bot.ts'), U = await import('../lib/users.ts'), { as, OWNER } = await import('../lib/tenant.ts'), { rawStore } = await import('../lib/store.ts'), T = await import('../lib/telegram.ts');
  delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_OWNER_ID; assert.equal(await B.getBot(), null);
  const token = '123456:' + 'A'.repeat(35); await B.saveBot({ token, username: 'kat_bot' }); assert.equal((await B.getBot())!.token, token); assert.ok(!JSON.stringify(await rawStore().getDoc('telegram-bot')).includes('AAAA'));
  await U.setOpen(true); const a = U.asTenant(await U.signUp('t1@x.kz', 'длинный пароль')), b = U.asTenant(await U.signUp('t2@x.kz', 'длинный пароль'));
  const first = await as(a, () => B.newCode()), code = await as(a, () => B.newCode()); assert.equal(await B.useCode(first, '1'), null); // only the newest link works
  assert.ok(!JSON.stringify(await rawStore().getDoc('telegram-links')).includes(code)); assert.equal(await B.useCode(code, '1', Date.now() + 16 * 6e4), null);
  const r = await Promise.all([B.useCode(code, '1'), B.useCode(code, '2')]); assert.equal(r.filter(Boolean).length, 1); const chat = r[0] ? '1' : '2';
  assert.equal((await B.whoIs(chat))!.uid, a.uid); assert.equal(await B.whoIs('3'), null); assert.equal(await as(a, () => B.chatId()), chat); assert.equal(await as(b, () => T.telegramOn()), false); assert.equal(await as(OWNER, () => T.telegramOn()), false);
  await B.useCode(await as(b, () => B.newCode()), chat); assert.equal((await B.whoIs(chat))!.uid, b.uid); assert.equal(await as(a, () => B.chatId()), ''); // one Telegram, one account
  await U.setBlocked(b.uid, true); assert.equal(await B.whoIs(chat), null); await U.setBlocked(b.uid, false); await B.unlink(b.uid); assert.equal(await B.whoIs(chat), null); await B.saveBot(null); assert.equal(await B.getBot(), null);
});

test('trends: fresh knowledge topics with a source; people, crime and films are left out', async () => {
  const T = await import('../lib/trends.ts'), { readPage } = await import('../lib/providers/http.ts'), { firstIn } = await import('../lib/store.ts'), real = globalThis.fetch; let n = 0;
  const long = ' Это длинное и спокойное описание предмета, которого хватает для короткого понятного вступления к статье. Второе предложение тоже есть.';
  const E: Record<string, string> = { 'Полярная ночь': 'Полярная ночь — период, когда Солнце не поднимается.' + long, 'Мандарин': 'Мандарин — плод растения.' + long, 'Кит': 'Кит — морское животное.' + long, 'Иван Иванов': 'Иван Иванов (род. 1980) — актёр.' + long, 'Ограбление': 'Ограбление, в котором были убиты люди.' + long, 'Коротко': 'Мало текста.' };
  globalThis.fetch = (async (u: string | URL | Request) => { n++; const url = new URL(String(u)); if (url.hostname === 'wikimedia.org') { const old = url.pathname.endsWith(new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10).replaceAll('-', '/')); return Response.json({ items: [{ articles: [{ article: 'Заглавная_страница', views: 9e6 }, ...Object.keys(E).map((k, i) => ({ article: k.replaceAll(' ', '_'), views: old ? 1000 : 1000 * (i + 1) }))] }] }); } const l = url.searchParams.get('titles')!.split('|').map(x => x.replaceAll('_', ' ')); return Response.json({ query: { pages: l.map(title => ({ title, extract: E[title] })) } }); }) as typeof fetch;
  try {
    const l = await T.refreshTrends('ru'); assert.deepEqual(l.map(t => t.title).sort(), ['Кит', 'Мандарин', 'Полярная ночь']); assert.equal(l.find(t => t.title === 'Кит')!.rise, 200); assert.ok(l.every(t => t.url.startsWith('https://ru.wikipedia.org/wiki/%') && t.about.length < 200)); assert.equal(l[0].title, 'Кит');
    const k = n; await T.refreshTrends('ru'); assert.equal(n, k); assert.equal((await T.savedTrends('ru')).stale, false); assert.match(await readPage(l[0].url), /морское животное/);
    globalThis.fetch = (async () => { throw new Error('down'); }) as typeof fetch; assert.deepEqual(await T.refreshTrends('kk'), []); assert.equal((await T.savedTrends('kk')).stale, false);
  } finally { globalThis.fetch = real; }
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => firstIn('t', 1000))).then(r => r.filter(Boolean).length), 1);
});

test('public links: only finished videos, only while the author wants it; growth counts real work', async () => {
  const S = await import('../lib/share.ts'), U = await import('../lib/users.ts'), G = await import('../lib/growth.ts'), { as } = await import('../lib/tenant.ts'), { store, mutate } = await import('../lib/store.ts');
  const u = U.asTenant(await U.signUp('s1@x.kz', 'длинный пароль')), key = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  const id = await as(u, async () => { const [ch] = await channels(), p = await createProject({ channelId: ch.id, topic: 'Привычки', lang: 'ru', seconds: 15 }); await run(p.id); await assert.rejects(S.shareVideo(p.id), /готовым/); await mutate(p.id, x => ({ ...x, state: 'READY', out: { ...x.out, final: x.out.draft } })); return p.id; }); if (key) process.env.ANTHROPIC_API_KEY = key;
  await assert.rejects(S.shareVideo(id), /не найдено/); const t = await as(u, () => S.shareVideo(id)); assert.equal(await as(u, () => S.shareVideo(id)), t); assert.ok(S.tokenOk(t)); assert.equal(await S.openShare('0'.repeat(16)), null); assert.equal(await S.openShare('../users'), null);
  const o = (await S.openShare(t))!; assert.equal(o.project.id, id); assert.match((await S.fileOf(o, 'video'))!, new RegExp('/u/' + u.uid + '/')); await S.bump(t, 'views'); assert.equal((await S.allShares())[0].views, 1);
  await U.setBlocked(u.uid, true); assert.equal(await S.openShare(t), null); await U.setBlocked(u.uid, false); await S.setOff(t, true); assert.equal(await S.openShare(t), null); await assert.rejects(as(u, () => S.shareVideo(id)), /закрыл/); await S.setOff(t, false);
  await as(u, () => S.unshare(id)); assert.equal(await S.openShare(t), null); const t2 = await as(u, () => S.shareVideo(id)); assert.notEqual(t2, t); assert.equal((await S.allShares()).length, 1);
  const act = (await G.activity())[u.uid]; assert.deepEqual([act.days.length, act.videos, act.finals], [1, 1, 0]);
  const D = 864e5, now = 1000 * D, m = G.measure([{ id: 'a', at: now - 20 * D }, { id: 'b', at: now - 20 * D }, { id: 'c', at: now - D, from: 'x' }], { a: { days: [980, 989, 999], videos: 2, finals: 1 }, b: { days: [980], videos: 1, finals: 0 } }, [{ views: 5 }, { views: 2 }], now);
  assert.deepEqual([m.week, m.active, m.activated, m.finished, m.back, m.backOf, m.views, m.fromLinks], [1, 1, 67, 33, 50, 2, 7, 1]); assert.equal(G.measure([], {}, []).back, null);
  await U.removeUser(u.uid); assert.equal(await S.openShare(t2), null);
});

test('animated scenes: whatever the model writes can be drawn, edits touch one scene, and the voice is live', async () => {
  const D = await import('../lib/director.ts'), { PROP_NAMES } = await import('../lib/media/stage.ts'), { PROPS } = await import('../lib/types.ts'), { alignWords } = await import('../lib/providers/tts.ts'), { ffmpeg, withDir } = await import('../lib/media/ffmpeg.ts');
  assert.deepEqual([...PROPS].sort(), [...PROP_NAMES].sort());
  const junk = D.cleanBoard({ cast: [{ id: 'zz', skin: 'plaid' }], scenes: [{ kind: 'list', items: ['один'] }, { kind: 'number', value: 'много' }, { kind: 'hero', actor: 'zz', actor2: 'zz', bg: 'rust', title: 'x '.repeat(90), labels: [{ text: 'a'.repeat(90) }, null] }, null] });
  assert.equal(junk.scenes.length, 4); assert.ok(junk.scenes.every((s, i) => s.kind === 'hero' && s.actor === 'a' && !s.actor2 && s.title.length <= 40 && (!i || s.bg !== junk.scenes[i - 1].bg)));
  const w = alignWords('Через 40 минут', [{ text: 'через', startSecond: 0, endSecond: .5 }, { text: 'сорок', startSecond: .5, endSecond: 1 }, { text: 'минут', startSecond: 1.2, endSecond: 1.8 }], 1.9)!; assert.equal(w.length, 3); assert.ok(w[2].s > .8 && w[2].e <= 1.8); assert.equal(alignWords('Длинная строка из многих слов', [{ text: 'да', startSecond: 0, endSecond: 1 }], 1), null);
  await look('story'); const mp3 = await withDir(async d => { await ffmpeg(['-f', 'lavfi', '-i', 'sine=220:duration=1.4', 'a.mp3'], d.path); return d.read('a.mp3'); });
  const real = globalThis.fetch, keep = { ...process.env }, n = { tts: 0, stt: 0, llm: 0 }; delete process.env.ANTHROPIC_API_KEY; delete process.env.FAL_KEY; delete process.env.ELEVENLABS_API_KEY; Object.assign(process.env, { AI_GATEWAY_API_KEY: 'gw', PER_VIDEO_MAX_USD: '0.8', MONTHLY_BUDGET_USD: '50' });
  const lines = ['Он потерял кошелёк.', 'Внутри было 200 000 тенге.', 'Он заблокировал карту и подал заявление.', 'А ты что бы сделал?']; let down = false;
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u), b = JSON.parse(String(init!.body)), model = (init!.headers as Record<string, string>)['ai-model-id'];
    if (url.endsWith('/speech-model')) { n.tts++; if (down) return new Response('no', { status: 402 }); assert.equal(model, 'elevenlabs/eleven-v4'); return Response.json({ audio: mp3.toString('base64') }); }
    if (url.endsWith('/transcription-model')) { n.stt++; assert.equal(b.mediaType, 'audio/wav'); return Response.json({ text: '', segments: [] }); }
    n.llm++; const pr = b.tools[0].input_schema.properties;
    const input = 'cast' in pr ? { cast: [{ id: 'a', name: 'Арман', hat: 'cap' }], scenes: [{ kind: 'hero', place: 'mountains', pose: 'wave', mood: 'happy' }, { kind: 'hero', place: 'street', pose: 'sad', mood: 'sad', prop: 'wallet' }, { kind: 'number', value: '200 000 ₸', prop: 'money' }, { kind: 'list', title: 'Что делать', items: ['Карта', 'Заявление'] }, { kind: 'title', title: 'А ты?' }] } : 'kind' in pr ? { kind: 'chat', title: 'Банк', items: ['>Заблокируйте карту', 'Готово'] } : { title: 'Кошелёк', hooks: [1, 2, 3].map(i => ({ angle: 'a', text: `Арман прилетел в Алматы ${i}.` })), recommended: 0, lines, stopWords: [], titles: ['t'], description: 'd', hashtags: [] };
    return Response.json({ content: [{ type: 'tool_use', input }], usage: { input_tokens: 100, output_tokens: 100 } });
  }) as typeof fetch;
  try {
    const pid = (await createProject({ channelId: 'main', topic: 'кошелёк', lang: 'ru', seconds: 15 })).id; await run(pid); let p = await get(pid);
    assert.equal(p.error, undefined); assert.equal(p.status, 'waiting'); assert.deepEqual(p.scenes.map(s => s.stage!.kind), ['hero', 'hero', 'number', 'list', 'title']); assert.ok(p.scenes.every(s => s.type === 'story' && s.voice.draft!.seconds < 1.6)); assert.deepEqual(n, { tts: 5, stt: 5, llm: 2 });
    const before = p.scenes.map(s => s.clip.draft); await apply(pid, { type: 'EDIT_VISUAL', sceneId: p.scenes[3].id, assetType: 'story', prompt: 'переписка с банком' }); await run(pid); p = await get(pid);
    assert.equal(p.scenes[3].stage!.kind, 'chat'); assert.deepEqual(p.scenes.map((s, i) => s.clip.draft !== before[i]), [false, false, false, true, true]); assert.equal(n.tts, 5); // the next scene opens from the changed colour
    down = true; await apply(pid, { type: 'EDIT_TEXT', sceneId: p.scenes[1].id, text: 'Он обронил кошелёк.' }); await run(pid); p = await get(pid); assert.equal(p.error, undefined); assert.equal(p.status, 'waiting'); // no credit left: the free voice takes over
    const q = await quote(p, (await channels())[0]); assert.deepEqual(q.items, []); assert.match(q.warnings.join(), /голос заново/); assert.match(p.log.at(-1)!.text, /402/); // the robot is never silent
    down = false; await apply(pid, { type: 'REVOICE' }); await run(pid); p = await get(pid); const q2 = await quote(p, (await channels())[0]); assert.deepEqual([q2.items, q2.warnings], [[], []]); await apply(pid, { type: 'APPROVE', hash: q2.hash }); await run(pid); p = await get(pid); assert.equal(p.error, undefined); assert.equal(p.state, 'READY'); assert.ok(await store().hasFile(p.out.cover!));
  } finally { globalThis.fetch = real; for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); }
});
