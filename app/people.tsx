'use client';
import { useCallback, useEffect, useState } from 'react';
import { Telegram } from './telegram';
import { send, usd, type Act, type Data } from './data';

const out = () => send('/api/logout', {}).finally(() => { location.href = '/'; });

export function Account({ data, act }: { data: Data; act: Act }) {
  const { me } = data, [busy, setBusy] = useState(false), [drop, setDrop] = useState(false), l = me.limits;
  return <><header className="head"><div><h1>Аккаунт</h1><p className="soft">{me.owner ? 'Вы владелец сайта' : me.email}</p></div><button onClick={out}>Выйти</button></header>
    {me.owner ? <p>Ваш пароль хранится в Vercel, в переменной APP_PASSWORD. Чтобы сменить его, измените переменную и сделайте Redeploy. Все ваши входы закроются.</p> : <>
      {l && <section className="facts"><h2>Бесплатные лимиты</h2><p>До {l.perDay} видео в сутки. Хранится {data.projects.length} из {l.kept}. Регулярных задач: до {l.tasks}.</p></section>}
      {data.telegram.bot && <Telegram data={data} act={act} />}
      <form className="form" onSubmit={async e => { e.preventDefault(); const el = e.currentTarget, f = new FormData(el); setBusy(true); if (await act(() => send('/api/account', { old: f.get('old'), password: f.get('password') }, 'PATCH'), 'Пароль изменён')) el.reset(); setBusy(false); }}><h2>Сменить пароль</h2><div className="two"><label>Текущий пароль<input name="old" type="password" autoComplete="current-password" required /></label><label>Новый, от 10 знаков<input name="password" type="password" autoComplete="new-password" minLength={10} required /></label></div><div><button className="go" disabled={busy}>Сменить пароль</button></div></form>
      <section className="form"><h2>Удалить аккаунт</h2><p>Видео, переписка и настройки удалятся сразу. Вернуть их не получится, поэтому сначала скачайте нужное.</p>{!drop ? <div><button onClick={() => setDrop(true)}>Удалить аккаунт</button></div> : <form className="form panel" onSubmit={async e => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); const r = await fetch('/api/account', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ old: f.get('old') }) }).catch(() => null); if (r?.ok) location.href = '/'; else { const t = (await r?.json().catch(() => null))?.error ?? 'Нет связи с сервером'; await act(() => Promise.reject(new Error(t))); setBusy(false); } }}><label>Введите пароль, чтобы подтвердить<input name="old" type="password" autoComplete="current-password" required autoFocus /></label><div className="row"><button className="bad" disabled={busy}>{busy ? 'Удаляю…' : 'Удалить навсегда'}</button><button type="button" onClick={() => setDrop(false)}>Отмена</button></div></form>}</section></>}</>;
}

type Person = { id: string; email: string; at: number; blocked: boolean; usd: number };
export function People({ say }: { say: (s: string) => void }) {
  const [d, setD] = useState<{ open: boolean; max: number; users: Person[] } | null>(null), [link, setLink] = useState<{ email: string; url: string } | null>(null), [sure, setSure] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const r = await fetch('/api/people').catch(() => null); if (r?.ok) setD(await r.json()); else say('Не удалось загрузить список'); }, [say]);
  useEffect(() => { load(); }, [load]);
  const go = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); } catch (e) { say((e as Error).message); } await load(); setBusy(false); setSure(''); };
  if (!d) return <p>Загружаю список</p>;
  return <><header className="head"><div><h1>Пользователи</h1><p className="soft">{d.users.length} из {d.max} мест занято. Регистрация {d.open ? 'открыта' : 'закрыта'}.</p></div><button disabled={busy} onClick={() => go(() => send('/api/people', { open: !d.open }, 'PATCH'))}>{d.open ? 'Закрыть регистрацию' : 'Открыть регистрацию'}</button></header>
    {link && <div className="panel linkbox"><p>Ссылка для {link.email}. Она работает сутки и один раз. Отправьте её только этому человеку.</p><input readOnly value={link.url} aria-label="Ссылка для нового пароля" onFocus={e => e.target.select()} /><div className="row"><button className="go" onClick={() => navigator.clipboard.writeText(link.url).then(() => say('Ссылка скопирована'), () => say('Скопируйте ссылку вручную'))}>Скопировать</button><button onClick={() => setLink(null)}>Закрыть</button></div></div>}
    {d.users.length ? <ul className="rows">{d.users.map(u => <li key={u.id} className={'who' + (u.blocked ? ' off' : '')}><div><b>{u.email}</b><p className="small soft">С {new Date(u.at).toLocaleDateString('ru-RU')}. Потрачено за месяц: {usd(u.usd)}{u.blocked && '. Заблокирован'}</p></div><div className="row"><button disabled={busy} onClick={() => go(async () => { const { token } = await send('/api/people/' + u.id, {}); setLink({ email: u.email, url: `${location.origin}/reset#${token}` }); })}>Новый пароль</button><button disabled={busy} onClick={() => go(() => send('/api/people/' + u.id, { blocked: !u.blocked }, 'PATCH'))}>{u.blocked ? 'Разблокировать' : 'Заблокировать'}</button><button className={sure === u.id ? 'bad' : ''} disabled={busy} onBlur={() => setSure('')} onClick={() => sure === u.id ? go(() => send('/api/people/' + u.id, null, 'DELETE')) : setSure(u.id)}>{sure === u.id ? 'Удалить со всеми видео?' : 'Удалить'}</button></div></li>)}</ul> : <div className="none"><p>Пока никто не зарегистрировался. Отправьте людям ссылку на сайт.</p></div>}</>;
}
