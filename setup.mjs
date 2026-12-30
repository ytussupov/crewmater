// Установщик Crewmater. Запуск: двойной клик по Crewmater.command или `node setup.mjs`.
// Можно запускать повторно: готовые шаги он узнаёт и пропускает, а сайт обновляет.
import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

process.chdir(path.dirname(fileURLToPath(import.meta.url)));
const VERCEL = ['npx', '--yes', 'vercel@69.10.0'], SUPA = ['npx', '--yes', 'supabase@3.8.0'];
const say = (s = '') => console.log(s), head = s => say(`\n\x1b[1m${s}\x1b[0m`), stop = s => { say(`\n${s}`); process.exit(1); };
const run = (cmd, args, { input, show } = {}) => {
  const r = spawnSync(cmd[0], [...cmd.slice(1), ...args], { encoding: 'utf8', input, maxBuffer: 5e7, stdio: show ? 'inherit' : ['pipe', 'pipe', 'pipe'] });
  return { ok: r.status === 0, out: r.stdout ?? '', err: (r.stderr ?? '') + (r.error?.message ?? '') };
};
const must = (r, what) => r.ok ? r : stop(`${what} Ответ сервиса:\n${(r.err || r.out).trim().slice(-900)}\n\nЗапустите установщик ещё раз. Если не поможет, откройте issue в репозитории.`);
const json = (r, what) => { const s = must(r, what).out, i = s.search(/[[{]/); try { return JSON.parse(s.slice(i)); } catch { stop(`${what} Непонятный ответ сервиса.`); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = async (u, o = {}) => { try { return await fetch(u, { ...o, signal: AbortSignal.timeout(20_000) }); } catch { return null; } };

const lines = []; let waiting = null, hidden = false, closed = false;
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
const write = rl._writeToOutput?.bind(rl); if (write) rl._writeToOutput = s => { if (!hidden || s.includes('\n')) write(hidden ? '\n' : s); };
const feed = l => { const w = waiting; waiting = null; w ? w(l) : lines.push(l); };
rl.on('line', feed); rl.on('SIGINT', () => stop('Остановлено. Можно продолжить позже: запустите установщик ещё раз.')); rl.on('close', () => { closed = true; if (waiting) feed(''); });
const ask = async (q, secret) => { process.stdout.write(q); hidden = !!secret; const a = lines.length ? lines.shift() : closed ? stop('Ввод закрыт. Запустите установщик ещё раз.') : await new Promise(r => waiting = r); hidden = false; return a.trim(); };
const yes = async q => /^(д|да|y|yes)$/i.test(await ask(`${q} (да/нет): `));
// Child programs need the keyboard for their own questions.
const shared = (cmd, args) => { rl.pause(); process.stdin.setRawMode?.(false); const r = run(cmd, args, { show: true }); process.stdin.setRawMode?.(true); rl.resume(); return r; };

say('\x1b[1mCrewmater: установка\x1b[0m\nЗаймёт около 10 минут. Пароли вы вводите только на сайтах сервисов.');

head('1. Vercel, здесь будет жить сайт');
if (!run(VERCEL, ['whoami']).ok) { say('Сейчас откроется вход. Войдите и вернитесь сюда.'); if (!shared(VERCEL, ['login']).ok) stop('Вход в Vercel не завершён.'); }
say('Вошли: ' + must(run(VERCEL, ['whoami']), 'Не удалось проверить вход в Vercel.').out.trim().split('\n').at(-1));
if (!existsSync('.vercel/project.json') && !shared(VERCEL, ['link', '--project', 'shadowcut']).ok) stop('Проект в Vercel не создан.');
const env = new Set((json(run(VERCEL, ['env', 'ls', '--environment', 'production', '--json']), 'Не удалось прочитать настройки Vercel.').envs ?? []).map(e => e.key));
const put = (k, v) => { must(run(VERCEL, ['env', 'add', k, '--environment', 'production', '--type', 'secret', '--force', '--yes'], { input: v }), `Не удалось сохранить ${k}.`); env.add(k); say(`  ${k} сохранён`); };

head('2. Supabase, здесь будут база и видео');
if (!run(SUPA, ['orgs', 'list', '-o', 'json']).ok) { say('Сейчас откроется вход. Войдите и вернитесь сюда.'); if (!shared(SUPA, ['login']).ok) stop('Вход в Supabase не завершён.'); }
const S = '.setup.json', saved = existsSync(S) ? JSON.parse(readFileSync(S, 'utf8')) : {};
const projects = json(run(SUPA, ['projects', 'list', '-o', 'json']), 'Не удалось прочитать проекты Supabase.');
const pid = p => p.ref ?? p.id;
let ref = projects.map(pid).find(r => r === saved.ref);
if (!ref) {
  const twin = projects.find(p => p.name === 'shadowcut');
  if (twin && await yes('В Supabase уже есть проект «shadowcut». Использовать его?')) ref = pid(twin);
  else {
    const orgs = json(run(SUPA, ['orgs', 'list', '-o', 'json']), 'Не удалось прочитать организации Supabase.');
    if (!orgs.length) stop('В Supabase нет организации. Создайте её на supabase.com/dashboard и запустите установщик снова.');
    let org = orgs[0];
    if (orgs.length > 1) { orgs.forEach((o, i) => say(`  ${i + 1}. ${o.name}`)); org = orgs[+await ask('Номер организации: ') - 1] ?? stop('Такого номера нет.'); }
    say(`Создам проект «shadowcut» в организации «${org.name}».\nНа бесплатном тарифе это ничего не стоит. Если организация на платном тарифе, Supabase может начать брать деньги за новый проект.`);
    if (!await yes('Создать?')) stop('Хорошо, проект не создан.');
    const p = json(run(SUPA, ['projects', 'create', 'shadowcut', '--org-id', org.id, '--db-password', randomBytes(24).toString('base64url'), '--region', 'eu-central-1', '-o', 'json']), 'Supabase не создал проект. На бесплатном тарифе число активных проектов ограничено: возможно, лишний нужно поставить на паузу.');
    ref = pid(Array.isArray(p) ? p[0] : p);
  }
  if (!/^[a-z]{20}$/.test(ref ?? '')) stop('Не удалось узнать номер проекта Supabase.');
  writeFileSync(S, JSON.stringify({ ref }));
}
const sql = a => run(SUPA, ['db', 'query', `--remote=${ref}`, '--yes', ...a]);
process.stdout.write('Жду, пока база запустится');
for (let i = 0; !sql(['--read-only', 'select 1']).ok; i++) { if (i > 40) { say(); must(sql(['--read-only', 'select 1']), 'База не ответила за несколько минут.'); } process.stdout.write('.'); await sleep(6000); }
say(' готово'); must(sql(['--file', 'supabase/schema.sql']), 'Не удалось создать таблицы.'); say('Таблицы созданы');
const keys = json(run(SUPA, ['projects', 'api-keys', `--remote=${ref}`, '--reveal', '-o', 'json']), 'Не удалось получить ключ базы.');
const list = Array.isArray(keys) ? keys : keys.keys ?? [], val = k => k.api_key ?? k.key ?? '';
const service = list.map(val).find(v => v.startsWith('sb_secret_')) ?? val(list.find(k => k.name === 'service_role') ?? {});
if (!service || /[*•·]/.test(service)) stop('Supabase не показал секретный ключ сервера. Проверьте ключ в настройках проекта Supabase.');
put('SUPABASE_URL', `https://${ref}.supabase.co`); put('SUPABASE_SERVICE_ROLE_KEY', service);

head('3. Пароль и ключи');
const cron = randomBytes(32).toString('hex'); put('CRON_SECRET', cron);
if (!env.has('APP_PASSWORD')) {
  let p; do { p = await ask('Придумайте пароль для входа на сайт, от 10 знаков (не виден при вводе). Enter, чтобы создать случайный: ', true); if (p && p.length < 10) say('Слишком короткий.'); } while (p && p.length < 10);
  if (!p) { p = randomBytes(12).toString('base64url'); say(`Ваш пароль: ${p}\nСохраните его сейчас, второй раз он не покажется.`); }
  put('APP_PASSWORD', p);
}
const checks = {
  ANTHROPIC_API_KEY: v => get('https://api.anthropic.com/v1/models', { headers: { 'x-api-key': v, 'anthropic-version': '2023-06-01' } }),
  PEXELS_API_KEY: v => get('https://api.pexels.com/v1/curated?per_page=1', { headers: { authorization: v } }),
};
for (const [k, about] of [
  ['ANTHROPIC_API_KEY', 'мозг напарника. Без него он не понимает просьбы. platform.claude.com, раздел API Keys, нужен баланс от $5'],
  ['FAL_KEY', 'кадры и AI-клип. fal.ai/dashboard/keys'],
  ['PEXELS_API_KEY', 'бесплатные видео. pexels.com/api'],
  ['ELEVENLABS_API_KEY', 'живой голос. elevenlabs.io, раздел API Keys'],
  ['ELEVENLABS_VOICE_ID', 'номер выбранного голоса в ElevenLabs'],
]) {
  if (env.has(k) || (k === 'ELEVENLABS_VOICE_ID' && !env.has('ELEVENLABS_API_KEY'))) continue;
  say(`\n${k}: ${about}`);
  for (;;) {
    const v = await ask('Вставьте ключ (не виден) или Enter, чтобы пропустить: ', true); if (!v) break;
    const r = await checks[k]?.(v); if (r && [401, 403].includes(r.status)) { say('Сервис не принял этот ключ. Проверьте и вставьте ещё раз.'); continue; }
    put(k, v); break;
  }
}

head('4. Telegram');
let bot = '';
const tg = async (m, b = {}) => { const r = await get(`https://api.telegram.org/bot${bot}/${m}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return r ? r.json().catch(() => ({})) : {}; };
if (env.has('TELEGRAM_BOT_TOKEN') && env.has('TELEGRAM_OWNER_ID')) say('Уже подключён');
else {
  say('Откройте в Telegram @BotFather, отправьте /newbot и скопируйте токен.');
  while (!bot) {
    bot = await ask('Токен бота (не виден) или Enter, чтобы пропустить: ', true); if (!bot) break;
    const me = await tg('getMe'); if (!me.ok) { say('Telegram не принял токен.'); bot = ''; continue; }
    await tg('deleteWebhook', { drop_pending_updates: true });
    say(`Теперь откройте https://t.me/${me.result.username} и нажмите Start. Жду до 5 минут.`);
    let from, offset = 0;
    for (const end = Date.now() + 300_000; !from && Date.now() < end;) {
      const u = await tg('getUpdates', { timeout: 10, offset });
      for (const x of u.result ?? []) { offset = x.update_id + 1; if (x.message?.chat.type === 'private' && !from) { const f = x.message.from; if (await yes(`Написал ${[f.first_name, f.last_name].filter(Boolean).join(' ')}${f.username ? ' @' + f.username : ''}. Это вы?`)) from = f; } }
      if (!u.ok) await sleep(2000);
    }
    if (!from) { say('Не дождался сообщения. Telegram можно подключить позже: запустите установщик ещё раз.'); bot = ''; break; }
    put('TELEGRAM_BOT_TOKEN', bot); put('TELEGRAM_OWNER_ID', String(from.id));
  }
}

head('5. Выкладываю сайт, это 2–4 минуты');
const dep = must(run(VERCEL, ['deploy', '--prod', '--yes']), 'Vercel не смог выложить сайт.');
const url = (dep.out + dep.err).match(/https:\/\/[\w.-]+\.vercel\.app/g)?.at(-1) ?? stop('Vercel не сообщил адрес сайта.');
const hosts = [...new Set(run(VERCEL, ['inspect', url, '--json']).out.match(/[\w-]+(?:\.[\w-]+)*\.vercel\.app/g) ?? [])].filter(h => !url.endsWith('/' + h)).sort((a, b) => a.length - b.length);
let site = '';
for (let i = 0; !site && i < 10; i++) { for (const h of [...hosts, new URL(url).host]) { const r = await get(`https://${h}/api/state`, { redirect: 'manual' }); if (r?.status === 401 && (r.headers.get('content-type') ?? '').includes('json')) { site = 'https://' + h; break; } } if (!site) await sleep(3000); }
if (!site) stop(`Сайт выложен, но не отвечает как нужно. Адрес: ${url}\nПроверьте логи проекта в Vercel.`);

head('6. Включаю расписание');
const dir = mkdtempSync(path.join(os.tmpdir(), 'sc-'));
try {
  const f = path.join(dir, 'cron.sql'); writeFileSync(f, readFileSync('supabase/cron.sql', 'utf8').replace('https://ВАШ-САЙТ.vercel.app', site).replace('ВАШ_CRON_SECRET', cron), { mode: 0o600 });
  say(sql(['--file', f]).ok ? 'Напарник просыпается каждые 10 минут' : 'Не получилось: пока он будет просыпаться раз в день. Остальное работает.');
} finally { rmSync(dir, { recursive: true, force: true }); }
if (bot) {
  const h = await tg('setWebhook', { url: site + '/api/telegram', secret_token: createHmac('sha256', bot).update('shadowcut-webhook-v1').digest('hex'), allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
  say(h.ok ? 'Telegram подключён' : 'Telegram не подключился. На сайте откройте «Сервисы» и вставьте токен в блок Telegram.');
}
head('Готово'); say(site);
if (process.platform === 'darwin') run(['open'], [site]);
process.exit(0);
