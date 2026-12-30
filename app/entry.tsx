'use client';
import { useEffect, useState } from 'react';
import { Clip } from './clip';
import { Word } from './ui';

type Mode = 'login' | 'signup' | 'reset';
const TEXT = { login: ['С возвращением', 'Войти'], signup: ['Создайте аккаунт', 'Создать аккаунт'], reset: ['Новый пароль', 'Сохранить и войти'] } as const;
export const TOPIC = 'shadowcut-topic';

export function Entry({ mode, closed }: { mode: Mode; closed?: boolean }) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [owner, setOwner] = useState(false), [token, setToken] = useState('');
  // The one-time code sits after #, so it never reaches server logs.
  useEffect(() => { if (mode === 'reset') { setToken(location.hash.slice(1)); history.replaceState(null, '', location.pathname); } }, [mode]);
  // A topic chosen on the front page waits here until the account exists.
  useEffect(() => { if (mode !== 'signup' || !location.hash.startsWith('#t=')) return; try { const [t, u] = JSON.parse(decodeURIComponent(location.hash.slice(3))); if (typeof t === 'string' && /^https:\/\/(ru|kk|en)\.wikipedia\.org\/wiki\//.test(u)) localStorage.setItem(TOPIC, `${t.slice(0, 80)}. Факты только из источника: ${decodeURI(u).slice(0, 300)}`); } catch {} history.replaceState(null, '', location.pathname + location.search); }, [mode]);
  return <main className="gate"><a className="posters" href="/" aria-label="Crewmater, на главную"><Clip name="save" /></a>
    <form onSubmit={async e => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setErr('');
      const r = await fetch('/api/' + mode, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: f.get('email') ?? '', password: f.get('password'), ...(mode === 'signup' ? { agree: !!f.get('agree'), from: new URLSearchParams(location.search).get('from') ?? undefined } : mode === 'reset' ? { token } : {}) }) }).catch(() => null);
      if (r?.ok) location.href = '/'; else { setErr((await r?.json().catch(() => null))?.error ?? 'Нет связи с сервером'); setBusy(false); } }}>
      <Word /><h1>{closed ? 'Регистрация закрыта' : owner ? 'Вход владельца' : TEXT[mode][0]}</h1>
      {closed ? <><p>Сейчас новых аккаунтов нет. Если у вас уже есть аккаунт, войдите.</p><a className="btn go" href="/login">Войти</a></> : <>
        {mode !== 'reset' && !owner && <label>Почта<input type="email" name="email" autoComplete="email" required maxLength={120} autoFocus /></label>}
        <label>Пароль<input type="password" name="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? undefined : 10} required aria-describedby={mode === 'login' ? undefined : 'pw'} /></label>
        {mode !== 'login' && <p id="pw" className="hint">Не меньше 10 знаков. Запишите его: письма для восстановления сайт пока не отправляет.</p>}
        {mode === 'signup' && <label className="check"><input type="checkbox" name="agree" required /><span>Мне есть 13 лет, и я согласен с <a href="/rules" target="_blank">правилами</a></span></label>}
        <button className="go" disabled={busy}>{busy ? 'Секунду…' : TEXT[mode][1]}</button>{err && <p className="err" role="alert">{err}</p>}
        {mode === 'login' && <p className="alt">{owner ? <button type="button" onClick={() => setOwner(false)}>Войти по почте</button> : <><a href="/signup">Создать аккаунт</a><button type="button" onClick={() => setOwner(true)}>Я владелец сайта</button></>}</p>}
        {mode === 'login' && !owner && <p className="hint">Забыли пароль? Напишите владельцу сайта, он пришлёт ссылку для нового.</p>}
        {mode === 'signup' && <p className="alt"><a href="/login">У меня уже есть аккаунт</a></p>}</>}
    </form></main>;
}
