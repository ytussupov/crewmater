'use client';
import { useState } from 'react';
import { send, type Act, type Data } from './data';

/** Two steps: the owner gives the site a bot once, then every person links their own Telegram with one press. */
export function Telegram({ data, act }: { data: Data; act: Act }) {
  const { bot, linked } = data.telegram, { owner } = data.me, [busy, setBusy] = useState(false), [url, setUrl] = useState(''), [form, setForm] = useState(false);
  const go = async (f: () => Promise<unknown>, done?: string) => { setBusy(true); const ok = await act(f, done); setBusy(false); return ok; };
  const token = <form className="form" onSubmit={async e => { e.preventDefault(); const el = e.currentTarget; if (await go(() => send('/api/telegram/connect', { token: new FormData(el).get('token') }), 'Бот подключён')) { el.reset(); setForm(false); setUrl(''); } }}>
    <ol className="todo"><li>Откройте <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">@BotFather</a> и отправьте ему <b>/newbot</b>.</li><li>Придумайте имя и адрес бота. Адрес должен заканчиваться на bot.</li><li>Скопируйте токен из ответа и вставьте сюда.</li></ol>
    <label>Токен бота<input name="token" type="password" autoComplete="off" required pattern="\s*\d{5,15}:[A-Za-z0-9_\-]{30,60}\s*" title="Токен выглядит так: цифры, двоеточие, длинный набор букв" /></label>
    <div className="row"><button className="go" disabled={busy}>{busy ? 'Проверяю' : 'Подключить бота'}</button>{form && <button type="button" onClick={() => setForm(false)}>Отмена</button>}</div></form>;
  return <section className="form box" id="telegram"><div><h2>Telegram</h2><p className="soft">Пишите напарнику, смотрите черновики и утверждайте видео прямо в мессенджере.</p></div>
    {!bot || form ? owner && token : linked ? <><p>Ваш Telegram подключён.</p><div className="row"><button disabled={busy} onClick={() => go(() => send('/api/telegram/link', null, 'DELETE'), 'Telegram отключён')}>Отключить мой Telegram</button>{owner && <button onClick={() => setForm(true)}>Сменить бота</button>}</div></>
      : <>{url ? <><p>Нажмите «Открыть бота», в Telegram нажмите «Запустить» и подтвердите. Ссылка работает 15 минут, никому её не отправляйте.</p><div className="row"><a className="btn go" href={url} target="_blank" rel="noreferrer">Открыть бота</a></div></> : <div className="row"><button className="go" disabled={busy} onClick={() => go(async () => setUrl((await send('/api/telegram/link', {})).url))}>Подключить мой Telegram</button>{owner && <button onClick={() => setForm(true)}>Сменить бота</button>}</div>}</>}
  </section>;
}
