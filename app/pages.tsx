'use client';
import { useEffect, useRef, useState } from 'react';
import { Start } from './shell';
import { Trends } from './trends';
import { Telegram } from './telegram';
import { TOPIC } from './entry';
import type { Skill } from '@/lib/skills';
import type { Task } from '@/lib/tasks';
import type { Channel, Lang } from '@/lib/types';
import { LANG, WD, WEEK, days, send, statusOf, usd, waits, type Act, type Data } from './data';
import { Icon, Mark } from './ui';

const Head = ({ t, p, children }: { t: string; p?: string; children?: React.ReactNode }) => <header className="head"><div><h1>{t}</h1>{p && <p className="soft">{p}</p>}</div>{children}</header>;
const Tabs = <T extends string>({ v, set, list }: { v: T; set: (v: T) => void; list: [T, string, number][] }) => <div className="tabs">{list.map(([k, t, n]) => <button key={k} aria-pressed={v === k} onClick={() => set(k)}>{t} <span>{n}</span></button>)}</div>;

const FIRST = ['Почему скидка не экономит', 'Как перестать листать ленту', 'Зачем муравьям пробки', 'Почему мы откладываем дела'];
export function Videos({ data, open }: { data: Data; open: (v: string) => void }) {
  const [f, setF] = useState<'all' | 'ask' | 'run' | 'done'>('all'), links = useRef<Record<string, string>>({}), l = data.projects;
  const is = { all: () => true, ask: waits, run: (x: typeof l[0]) => x.status === 'working', done: (x: typeof l[0]) => x.state === 'READY' && x.status !== 'error' }, show = l.filter(is[f]);
  if (!l.length) return <Start title="Здесь будут ваши видео" text="Опишите тему одной фразой. Crew напишет сценарий, нарисует сцены и озвучит. Черновик обычно готов через минуту." button="Новое видео" go={() => open('new')} chips={FIRST} pick={i => { try { localStorage.setItem(TOPIC, FIRST[i]); } catch {} open('chat'); }} scenes={['sleep', 'sale', 'ants']} />;
  return <><Head t="Видео"><button className="go" onClick={() => open('new')}><Icon n="plus" />Новое видео</button></Head>
    {!!l.length && <Tabs v={f} set={setF} list={[['all', 'Все', l.length], ['ask', 'Ждут вас', l.filter(is.ask).length], ['run', 'В работе', l.filter(is.run).length], ['done', 'Готовые', l.filter(is.done).length]]} />}
    {show.length ? <div className="grid">{show.map(x => <button key={x.id} className="tile" onClick={() => open(x.id)}><span className="pic">{x.thumb ? <img src={links.current[x.thumb.key] ??= x.thumb.url} alt="" loading="lazy" /> : <Mark />}{!!x.seconds && <span className="len">0:{String(Math.min(59, Math.round(x.seconds))).padStart(2, '0')}</span>}</span><b>{x.title}</b><span className={'st ' + (waits(x) ? 'ask' : x.status === 'working' ? 'run' : 'done')}>{statusOf(x)}</span></button>)}</div>
      : <div className="none"><p>Здесь пока пусто.</p></div>}</>;
}

export function Brief({ data, open, act }: { data: Data; open: (v: string) => void; act: Act }) {
  const ch = data.channels[0], [langs, setLangs] = useState<Lang[]>([ch.lang]), [busy, setBusy] = useState(false);
  const make = (b: object) => act(async () => open((await send('/api/projects', { channelId: ch.id, langs, seconds: 30, ...b })).id));
  return <><form className="form" onSubmit={async e => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); await act(async () => open((await send('/api/projects', { channelId: ch.id, topic: f.get('topic'), url: f.get('url'), seconds: +f.get('seconds')!, langs })).id)); setBusy(false); }}>
    <Head t="Новое видео" p="Черновик соберётся бесплатно. Цена финала появится до того, как вы её утвердите." />
    <label>О чём видео<textarea name="topic" className="big" maxLength={1500} placeholder="Почему мы берём телефон, даже когда нет уведомлений" /></label>
    <div className="two"><label>Ссылка на источник<input name="url" type="url" placeholder="https://" /></label><label>Длина<select name="seconds" defaultValue="30">{[15, 30, 45, 60].map(s => <option key={s} value={s}>{s} секунд</option>)}</select></label></div>
    <fieldset><legend>Языки</legend><div className="row">{(Object.keys(LANG) as Lang[]).map(l => <button type="button" key={l} className="chip" aria-pressed={langs.includes(l)} onClick={() => setLangs(langs.includes(l) ? langs.filter(x => x !== l) : [...langs, l])}>{LANG[l]}</button>)}</div></fieldset>
    <div><button className="go" disabled={busy || !langs.length}>{busy ? 'Начинаю…' : 'Сделать черновик'}</button></div>
  </form>
    {!!data.trends.length && <section className="now"><h2>Сегодня об этом читают</h2><p className="soft">Самые заметные темы дня в Википедии. Crew возьмёт факты из статьи и укажет источник в описании.</p><Trends list={data.trends.slice(0, 9)} busy={busy || !langs.length} pick={async t => { setBusy(true); await make({ topic: `«${t.title}»: самое неожиданное, что стоит об этом знать. Факты только из источника.`, url: t.url }); setBusy(false); }} /></section>}</>;
}

const IDEAS: Omit<Task, 'id' | 'nextAt'>[] = [
  { title: 'Черновик каждое утро', instruction: 'Посмотри свежие темы дня, выбери ту, что подходит каналу и ещё не выходила, и собери черновик на 30 секунд по источнику.', days: [1, 2, 3, 4, 5], time: '08:50' },
  { title: 'Темы на неделю', instruction: 'Предложи пять тем на неделю с первой фразой для каждой. Видео не начинай, дождись моего выбора.', days: [1], time: '09:20' },
  { title: 'Итоги недели', instruction: 'Коротко напиши, какие видео вышли за неделю, какие черновики ждут решения и сколько потрачено.', days: [0], time: '18:40' },
];
export function Tasks({ data, open, act }: { data: Data; open: (v: string) => void; act: Act }) {
  const [form, setForm] = useState<(Omit<Task, 'id' | 'nextAt'> & { id?: string }) | null>(null), [f, setF] = useState<'all' | 'on' | 'off'>('all'), [sure, setSure] = useState(''), l = data.tasks, on = l.filter(t => !t.paused), show = f === 'all' ? l : f === 'on' ? on : l.filter(t => t.paused);
  const blank = { title: '', instruction: '', days: [1, 2, 3, 4, 5], time: '09:10' };
  if (!l.length && !form) return <Start title="Crew может работать сам" text={`Дайте ему регулярную задачу, и он выполнит её в назначенное время.${data.keys.cron ? '' : ' Утренние задачи идут между 9 и 10 часами, остальные ждут, пока кто-нибудь откроет сайт.'}`} button="Новая задача" go={() => setForm(blank)} chips={IDEAS.map(i => i.title)} pick={i => setForm(IDEAS[i])} scenes={['walk', 'save', 'steppe']} />;
  return <><Head t="Расписание" p={`Что ${data.chat.name} делает сам, без напоминаний. Время: ${data.timezone}.`}>{!form && <button className="go" onClick={() => setForm(blank)}><Icon n="plus" />Новая задача</button>}</Head>
    {!data.keys.cron && <p className="note">Задачи запускаются утром между 9 и 10 часами, а в остальное время, когда сайт кто-то открывает.{data.me.owner && ' Чтобы они шли минута в минуту, включите фоновый режим в «Сервисах».'}</p>}
    {form && <TaskForm key={form.id ?? form.title} t={form} close={() => setForm(null)} save={t => act(() => form.id ? send('/api/tasks/' + form.id, t, 'PATCH') : send('/api/tasks', t), 'Задача сохранена').then(ok => { if (ok) setForm(null); })} />}
    {!!l.length && <Tabs v={f} set={setF} list={[['all', 'Все', l.length], ['on', 'Работают', on.length], ['off', 'На паузе', l.length - on.length]]} />}
    <ul className="rows">{show.map(t => <li key={t.id} className={t.paused ? 'off' : ''}><div><h3>{t.title}</h3><p className="soft">{t.instruction}</p><p className="small">{t.once ? `Один раз: ${new Date(t.nextAt).toLocaleString('ru-RU', { timeZone: data.timezone, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}${t.paused ? ', на паузе' : ''}` : t.paused ? `На паузе, ${days(t.days)} в ${t.time}` : `${days(t.days)} в ${t.time}. Следующий раз ${new Date(t.nextAt).toLocaleString('ru-RU', { timeZone: data.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}</p></div>
      <div className="row"><button onClick={() => act(() => send('/api/tasks/' + t.id, {})).then(ok => { if (ok) open('chat'); })}>Запустить сейчас</button><button onClick={() => act(() => send('/api/tasks/' + t.id, { paused: !t.paused }, 'PATCH'))}>{t.paused ? 'Включить' : 'На паузу'}</button>{!t.once && <button onClick={() => setForm(t)}>Изменить</button>}<button className={sure === t.id ? 'bad' : ''} onBlur={() => setSure('')} onClick={() => sure === t.id ? act(() => send('/api/tasks/' + t.id, null, 'DELETE'), 'Задача удалена') : setSure(t.id)}>{sure === t.id ? 'Точно удалить?' : 'Удалить'}</button></div></li>)}</ul>
    {l.length < 3 && !form && <section className="more"><h2>С чего начать</h2><div className="starts">{IDEAS.filter(i => !l.some(t => t.title === i.title)).map(i => <button key={i.title} onClick={() => setForm(i)}><b>{i.title}</b><span>{i.instruction}</span></button>)}</div></section>}</>;
}
function TaskForm({ t, save, close }: { t: Omit<Task, 'id' | 'nextAt'>; save: (t: object) => Promise<void>; close: () => void }) {
  const [d, setD] = useState(t.days), [busy, setBusy] = useState(false);
  return <form className="form panel" onSubmit={async e => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); await save({ title: f.get('title'), instruction: f.get('instruction'), time: f.get('time'), days: d }); setBusy(false); }}>
    <label>Название<input name="title" required maxLength={80} defaultValue={t.title} autoFocus /></label><label>Что делать<textarea name="instruction" required minLength={5} maxLength={1000} defaultValue={t.instruction} placeholder="Напишите так, как объяснили бы коллеге" /></label>
    <div className="two"><fieldset><legend>Дни</legend><div className="row tight">{WEEK.map(w => <button type="button" key={w} className="chip" aria-pressed={d.includes(w)} onClick={() => setD(d.includes(w) ? d.filter(x => x !== w) : [...d, w])}>{WD[w]}</button>)}</div></fieldset><label>Время<input name="time" type="time" required defaultValue={t.time} /></label></div>
    <div className="row"><button className="go" disabled={busy || !d.length}>Сохранить</button><button type="button" onClick={close}>Отмена</button></div></form>;
}

export function Skills({ data, act }: { data: Data; act: Act }) {
  const [form, setForm] = useState<Skill | 'new' | null>(null), [busy, setBusy] = useState(false), l = data.skills ?? [], cur = form === 'new' ? null : form;
  const row = (s: Skill) => <li key={s.id} className={s.on ? '' : 'off'}><div><h3>{s.name}</h3><p className="soft">{s.about || s.text}</p>{!s.own && <details><summary>Показать правило</summary><p className="small">{s.text}</p></details>}</div><div className="row">{s.own && <><button onClick={() => setForm(s)}>Изменить</button><button onClick={() => act(() => send('/api/skills/' + s.id, null, 'DELETE'), 'Навык удалён')}>Удалить</button></>}<button role="switch" aria-checked={s.on} aria-label={s.name} className="switch" onClick={() => act(() => send('/api/skills/' + s.id, { on: !s.on }, 'PATCH'))}><i /></button></div></li>;
  const own = l.filter(s => s.own);
  return <><Head t="Навыки" p={`Правила, которым ${data.chat.name} следует в чате и в каждом сценарии.`}>{!form && <button className="go" onClick={() => setForm('new')}><Icon n="plus" />Новый навык</button>}</Head>
    {form && <form key={cur?.id ?? 'new'} className="form panel" onSubmit={async e => { e.preventDefault(); const f = new FormData(e.currentTarget), b = { name: f.get('name'), text: f.get('text') }; setBusy(true); if (await act(() => cur ? send('/api/skills/' + cur.id, b, 'PATCH') : send('/api/skills', b), 'Навык сохранён')) setForm(null); setBusy(false); }}><label>Название<input name="name" required minLength={2} maxLength={60} defaultValue={cur?.name} autoFocus /></label><label>Правило<textarea name="text" required minLength={10} maxLength={800} defaultValue={cur?.text} placeholder="Например: заканчивай каждое видео вопросом и не делай больше шести сцен" /></label><div className="row"><button className="go" disabled={busy}>Сохранить</button><button type="button" onClick={() => setForm(null)}>Отмена</button></div></form>}
    {!!own.length && <><h2>Ваши</h2><ul className="rows">{own.map(row)}</ul></>}<h2>Готовые</h2><ul className="rows">{l.filter(s => !s.own).map(row)}</ul></>;
}

export function Links({ data, act }: { data: Data; act: Act }) {
  const k = data.keys;
  const list: [string, boolean, string, string][] = [
    ['ИИ и живой голос', k.llm, 'Понимает просьбы, пишет сценарии, рисует сцены и озвучивает.', 'На Vercel включается сам. Иначе добавьте ANTHROPIC_API_KEY.'],
    ['Кадры и AI-клип, fal', k.fal, 'Для стиля «Кадры с движением». Платно, цена видна до запуска.', 'Не обязательно. Добавьте FAL_KEY.'],
    ['Свой голос, ElevenLabs', k.eleven, 'Озвучивает финал вашим голосом из ElevenLabs.', 'Не обязательно. Добавьте ELEVENLABS_API_KEY и ELEVENLABS_VOICE_ID.'],
    ['Сток-видео, Pexels', k.pexels, 'Подбирает съёмки природы, города и быта. Бесплатно.', 'Добавьте PEXELS_API_KEY.'],
  ];
  const n = list.filter(x => x[1]).length + (data.telegram.linked ? 1 : 0) + (k.cron ? 1 : 0);
  return <><Head t="Сервисы" p={`Работает ${n} из ${list.length + 2}. Telegram подключается прямо здесь, остальные ключи добавляются в Vercel: Settings, Environment Variables, затем Redeploy.`} />
    <Background on={k.cron} />
    <Telegram data={data} act={act} />
    <ul className="rows">{list.map(([t, on, yes, no]) => <li key={t}><div><h3>{t}</h3><p className="soft">{yes}</p>{!on && <p className="small">{no}</p>}</div><span className={'st ' + (on ? 'done' : 'idle')}>{on ? 'Работает' : 'Не подключено'}</span></li>)}</ul></>;
}

export function Memory({ ch, act, owner, say }: { say: (s: string) => void; owner: boolean; ch: Channel; act: Act }) {
  const [c, set] = useState(ch), up = (x: Partial<Channel>) => set({ ...c, ...x }), [words, setWords] = useState(ch.stopWords.join(', '));
  return <form className="form" onSubmit={e => { e.preventDefault(); act(() => send('/api/channels/' + c.id, { ...c, stopWords: words.split(',').map(x => x.trim()).filter(Boolean) }, 'PUT'), 'Память сохранена'); }}>
    <Head t="Память" p="Напарник сверяется с этим перед каждым сценарием." />
    <div className="two"><label>Название канала<input required value={c.name} onChange={e => up({ name: e.target.value })} /></label><label>Ник на видео<input value={c.handle} placeholder="@kanal" onChange={e => up({ handle: e.target.value })} /></label></div>
    <label>Ниша<textarea required value={c.niche} onChange={e => up({ niche: e.target.value })} /></label><label>Тон<input value={c.tone} onChange={e => up({ tone: e.target.value })} /></label><label>Визуальный стиль<textarea value={c.style} onChange={e => up({ style: e.target.value })} /></label>
    <label>Запрещённые слова, через запятую<textarea value={words} onChange={e => setWords(e.target.value)} /></label>
    <div className="two"><label>Стиль видео<select value={c.look ?? 'story'} onChange={e => up({ look: e.target.value as Channel['look'] })}><option value="story">Анимация с героями</option><option value="photo">Кадры с движением</option></select></label></div>
    <VoicePick c={c} up={up} say={say} />
    <div className="two"><label>Основной язык<select value={c.lang} onChange={e => up({ lang: e.target.value as Lang })}>{(Object.keys(LANG) as Lang[]).map(l => <option key={l} value={l}>{LANG[l]}</option>)}</select></label><label>Музыка<select value={c.music} onChange={e => up({ music: e.target.value as Channel['music'] })}><option value="tense">Напряжение</option><option value="calm">Спокойно</option><option value="drive">Драйв</option><option value="none">Без музыки</option></select></label></div>
    {owner && <label>Voice ID в ElevenLabs<input value={c.voiceId} onChange={e => up({ voiceId: e.target.value })} /></label>}
    <section><h2>Чему научили ваши правки</h2>{c.lessons.length ? <ul className="rows">{c.lessons.map((l, i) => <li key={l}><p>{l}</p><button type="button" onClick={() => up({ lessons: c.lessons.filter((_, j) => j !== i) })}>Забыть</button></li>)}</ul> : <p className="soft">Пока пусто. Исправьте реплику в черновике, и напарник это запомнит.</p>}</section>
    <div className="savebar"><button className="go">Сохранить</button></div></form>;
}

const VOICE: [NonNullable<Channel['narrator']>, string][] = [['m', 'Мужской 1'], ['m2', 'Мужской 2'], ['f', 'Женский 1'], ['f2', 'Женский 2']];
function VoicePick({ c, up, say }: { c: Channel; up: (x: Partial<Channel>) => void; say: (s: string) => void }) {
  const [busy, setBusy] = useState(''), player = useRef<HTMLAudioElement | null>(null);
  const play = async (who: string) => { setBusy(who); try { const { url } = await send('/api/voice', { who, lang: c.lang }); player.current?.pause(); player.current = new Audio(url); await player.current.play(); } catch (e) { say((e as Error).message); } setBusy(''); };
  return <fieldset><legend>Голос видео</legend><div className="voices">{VOICE.map(([k, t]) => <div key={k} className={(c.narrator ?? 'm') === k ? 'on' : ''}><button type="button" aria-pressed={(c.narrator ?? 'm') === k} onClick={() => up({ narrator: k })}>{t}</button><button type="button" disabled={!!busy} onClick={() => play(k)} aria-label={`Послушать: ${t}`}><Icon n="play" />{busy === k ? 'Записываю…' : 'Послушать'}</button></div>)}</div><p className="soft small">Выберите голос и нажмите «Сохранить». В готовом черновике после этого нажмите «Записать голос заново».</p></fieldset>;
}

export function Usage({ data }: { data: Data }) {
  const { budget: b, usage } = data; if (!usage) return <p>Считаю…</p>;
  const sum = (key: 'where' | 'label') => { const m = new Map<string, { usd: number; n: number }>(); for (const u of usage) { const x = m.get(u[key]) ?? { usd: 0, n: 0 }; m.set(u[key], { usd: x.usd + u.usd, n: x.n + 1 }); } return [...m].sort((a, c) => c[1].usd - a[1].usd); };
  const table = (h: string, l: ReturnType<typeof sum>) => <section><h2>{h}</h2><table><thead><tr><th>Название</th><th>Запросов</th><th>Сумма</th></tr></thead><tbody>{l.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v.n}</td><td>{usd(v.usd)}</td></tr>)}</tbody></table></section>;
  return <><Head t="Расходы" p={data.me.owner ? 'С начала месяца, вместе со всеми пользователями. Когда лимит кончится, платные шаги остановятся сами.' : 'С начала месяца.'} />
    <div className="spent"><p><b>{usd(b.month)}</b> из {usd(b.monthly)}</p><div className="meter" role="img" aria-label={`Потрачено ${usd(b.month)} из ${usd(b.monthly)}`}><i style={{ width: Math.min(100, b.month / (b.monthly || 1) * 100) + '%' }} /></div><p className="soft small">{data.me.owner ? `На одно видео и на разговоры за день: не больше ${usd(b.perVideo)}. ИИ для текста списывается из бесплатных кредитов Vercel, пока они есть.` : 'Вы ничего не платите. Это бесплатный запас, который обновляется каждый месяц.'}</p></div>
    {usage.length ? <div className="twocol">{table('На что ушло', sum('where'))}{table('За какую работу', sum('label'))}</div> : <p className="soft">В этом месяце расходов не было.</p>}</>;
}

/** Free Vercel wakes a site once a day. The database can knock every five minutes instead. */
function Background({ on }: { on: boolean }) {
  const [host, setHost] = useState(''), [done, setDone] = useState(false); useEffect(() => setHost(location.origin), []);
  const sql = `create extension if not exists pg_cron;\ncreate extension if not exists pg_net;\nselect cron.schedule('crewmater', '*/5 * * * *', $$\n  select net.http_get(url := '${host}/api/cron', timeout_milliseconds := 5000)\n$$);`;
  return <section className="form box"><div><h2>Фоновый режим</h2><p className="soft">{on ? 'Crew просыпается каждые 5 минут, даже когда сайт закрыт.' : 'Сейчас Crew сразу отвечает клиентам, но сам просыпается только утром или когда открыт сайт. Включите один раз, это бесплатно.'}</p></div>{on ? <p className="st done">Работает</p> : <><ol className="todo"><li>Скопируйте код.</li><li>Откройте <a href="https://supabase.com/dashboard/project/_/sql/new" target="_blank" rel="noreferrer">SQL Editor в Supabase</a> и выберите проект этого сайта.</li><li>Вставьте код и нажмите Run. Через 10 минут здесь появится «Работает».</li></ol><textarea readOnly value={sql} aria-label="Код для Supabase" onFocus={e => e.target.select()} /><div><button className="go" onClick={() => navigator.clipboard.writeText(sql).then(() => setDone(true), () => {})}>{done ? 'Скопировано' : 'Скопировать код'}</button></div></>}</section>;
}
