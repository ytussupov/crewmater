// Выкладывает новую версию в уже созданный проект Vercel «shadowcut». Настройки и базу не меняет.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.chdir(path.dirname(fileURLToPath(import.meta.url)));
const V = ['--yes', 'vercel@69.10.0'];
const run = (args, show) => { const r = spawnSync('npx', [...V, ...args], { encoding: 'utf8', stdio: show ? 'inherit' : ['ignore', 'pipe', 'pipe'] }); return { ok: r.status === 0, out: r.stdout ?? '' }; };
const stop = s => { console.log('\n' + s); process.exit(1); };
console.log('Обновляю Crewmater. Это 3–5 минут.');
if (!run(['whoami']).ok) { console.log('\nСейчас откроется вход в Vercel. Подтвердите его в браузере и вернитесь сюда.'); if (!run(['login'], true).ok) stop('Вход не завершён. Запустите файл ещё раз.'); }
if (!run(['project', 'inspect', 'shadowcut']).ok) stop('В этом аккаунте Vercel нет проекта shadowcut. Возможно, вы вошли в другой аккаунт. Ничего не изменено.');
if (!run(['link', '--yes', '--project', 'shadowcut'], true).ok) stop('Не удалось связать папку с проектом.');
if (!run(['env', 'ls', '--environment', 'production']).out.includes('APP_PASSWORD')) stop('Это не тот проект: в нём нет APP_PASSWORD. Сайт не изменён.');
if (!run(['deploy', '--prod', '--yes'], true).ok) stop('Не получилось выложить. Причина указана в последних строках выше.');
console.log('\nГотово: https://crewmater.vercel.app');
