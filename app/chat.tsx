'use client';
import { useEffect, useRef, useState } from 'react';
import type { UserEvent } from '@/lib/types';
import { send, usd, type Act, type Card, type Data } from './data';
import { Clip } from './clip';
import { TOPIC } from './entry';
import { Icon, Mark } from './ui';

/** Four roles, shown as frames of a storyboard. Each picture is a real scene from the engine. `go` opens a section instead of filling the message. */
const START: { clip: string; job: string; say: string; rate: string; ask?: string; go?: string }[] = [
  { clip: 'sale', job: 'Администратор', say: 'Буду отвечать вашим клиентам', rate: 'Круглосуточно', go: 'desk' },
  { clip: 'save', job: 'Секретарь', say: 'Напишу коммерческое предложение', rate: 'За минуту', ask: 'Напиши коммерческое предложение от нашей компании для клиента: ' },
  { clip: 'base', job: 'Аналитик', say: 'Посчитаю продажи по вашей таблице', rate: 'Точно, без ИИ', go: 'docs' },
  { clip: 'steppe', job: 'Монтажёр', say: 'Сделаю видео из одной фразы', rate: 'Черновик за минуту', ask: 'Сделай видео про то, ' },
];
const day = (t: number) => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? 'Сегодня' : d.toDateString() === new Date(+n - 864e5).toDateString() ? 'Вчера' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }); };
const time = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

/** A reply to a customer. Nothing leaves without this button. */
function DraftCard({ d, sent, act }: { d: { id: string; to: string; text: string }; sent: boolean; act: Act }) {
  const [text, setText] = useState(d.text), [busy, setBusy] = useState(false);
  return <article className="paper draft"><b>Ответ для: {d.to}</b>{sent ? <><p className="text soft">{text}</p><p className="st done">Отправлен</p></> : <><textarea value={text} maxLength={2000} aria-label={'Ответ для ' + d.to} onChange={e => setText(e.target.value)} /><div className="row"><button className="yes" disabled={busy || !text.trim()} onClick={async () => { setBusy(true); await act(() => send('/api/drafts/' + d.id, { text }), 'Отправлено клиенту'); setBusy(false); }}>Отправить клиенту</button></div></>}</article>;
}

export function Chat({ data, open, act }: { data: Data; open: (v: string) => void; act: Act }) {
  const { chat, cards, projects } = data, [text, setText] = useState(() => { try { const t = localStorage.getItem(TOPIC); localStorage.removeItem(TOPIC); return t ? t[0] === '!' ? t.slice(1) : `Сделай видео: ${t}` : ''; } catch { return ''; } }), [busy, setBusy] = useState(false), end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null), links = useRef<Record<string, string>>({});
  const lastId = chat.msgs.at(-1)?.id;
  useEffect(() => { if (lastId) end.current?.scrollIntoView({ block: 'end' }); }, [lastId, chat.busy]);
  const go = async (t: string) => { if (!t.trim() || busy) return; setBusy(true); if (await act(() => send('/api/chat', { text: t }))) setText(''); setBusy(false); };
  const event = async (id: string, e: UserEvent) => { setBusy(true); await act(() => send(`/api/projects/${id}/events`, e)); setBusy(false); };
  // each video gets one card, under the latest message that mentions it
  const place = new Map<string, Card[]>(); for (const c of cards) { const m = chat.msgs.findLast(x => x.projects?.includes(c.id)); if (m) place.set(m.id, [...place.get(m.id) ?? [], c]); }
  const run = projects.filter(p => p.status === 'working');
  return <div className="talk">
    <section className="chat" aria-label="Чат">
      <header className="chathead"><span className="ava"><Mark /></span><div><h1>{chat.name}</h1><p>{chat.busy ? chat.step || 'Читаю' : run.length ? `Собирает видео: ${run.length}` : 'На связи'}</p></div></header>
      <div className="feed" aria-live="polite">
        {!chat.msgs.length && <div className="hello"><div className="line bot"><span className="ava"><Mark /></span><div><p className="by"><b>{chat.name}</b></p><p>Привет, я {chat.name}. Вот с чего можно начать. Выберите кадр или напишите свою задачу внизу.</p></div></div>
          {!data.keys.llm && <p className="err">ИИ ещё не подключён, поэтому пока получится только пример. {data.me.owner && 'Откройте «Сервисы».'}</p>}
          <div className="board">{START.map((x, i) => <button key={x.clip} onClick={() => { if (x.go) return open(x.go); setText(x.ask!); box.current?.focus(); }}><span className="shot"><Clip name={x.clip} /><i>{i + 1}</i></span><small>{x.job}</small><b>{x.say}</b><span className="rate"><Icon n={i ? 'play' : 'repeat'} />{x.rate}</span></button>)}</div>
          {!!data.trends.length && <section className="now"><h2>Сегодня об этом читают</h2><div className="chips">{data.trends.slice(0, 7).map(t => <button key={t.id} title={t.about} onClick={() => { setText(`Сделай видео на тему «${t.title}». Факты только из источника: ${decodeURI(t.url)}`); box.current?.focus(); }}>{t.title}</button>)}</div></section>}</div>}
        {chat.msgs.map((m, i) => { const bot = m.who === 'agent', prev = chat.msgs[i - 1]; return <div key={m.id}>
          {(!prev || day(prev.at) !== day(m.at)) && <p className="day"><span>{day(m.at)}</span></p>}
          <div className={'line' + (bot ? ' bot' : '')}>
            <span className="ava">{bot ? <Mark /> : m.who === 'task' ? <Icon n="tasks" /> : 'Вы'}</span>
            <div className="said"><p className="by"><b>{bot ? chat.name : m.who === 'task' ? 'Расписание' : 'Вы'}</b> <time dateTime={new Date(m.at).toISOString()} suppressHydrationWarning>{time(m.at)}</time>{m.via === 'telegram' && <span> из Telegram</span>}</p>
              <p className="text">{m.text}</p>
              {!!m.did?.length && <details className="did"><summary>Сделано шагов: {m.did.length}</summary><ol>{m.did.map((d, k) => <li key={k}>{d}</li>)}</ol></details>}
              {m.papers?.map(d => <article key={d.id} className="paper"><Icon n="docs" /><b>{d.title}</b><div className="row"><button onClick={() => open('docs/' + d.id)}>Открыть</button><a className="btn" href={`/api/papers/${d.id}?as=docx`}>Word</a></div></article>)}
              {m.drafts?.map(d => <DraftCard key={d.id} d={d} sent={chat.sent.includes(d.id)} act={act} />)}
              {place.get(m.id)?.map(c => <article key={c.id} className="card">
                {c.key && c.video ? <video key={c.key} src={links.current[c.key] ??= c.video} controls playsInline preload="metadata" /> : <div className="hold">{c.step || 'Готовлю'}</div>}
                <div><h3>{c.title}</h3><p className={c.status === 'error' ? 'err' : 'soft'}>{c.status === 'error' ? c.error : c.status === 'working' ? c.step || 'В работе' : c.state === 'READY' ? 'Видео готово' : 'Черновик ждёт вашего решения'}</p>
                  {c.quote && <p className="small soft">{c.quote.items.length ? c.quote.items.map(x => `${x.label}: ${usd(x.usd)}`).join('. ') : c.quote.warnings.join('. ')}</p>}
                  <div className="row">{c.quote && <button className="yes" disabled={busy} onClick={() => event(c.id, { type: 'APPROVE', hash: c.quote!.hash })}>Утвердить, {usd(c.quote.usd)}</button>}{c.status === 'error' && <button className="go" disabled={busy} onClick={() => event(c.id, { type: 'RETRY' })}>Попробовать ещё раз</button>}<button onClick={() => open(c.id)}>{c.state === 'READY' ? 'Скачать' : 'Открыть сцены'}</button></div></div>
              </article>)}
            </div></div></div>; })}
        {chat.busy && <div className="line bot"><span className="ava live"><Mark /></span><div className="said"><p className="by"><b>{chat.name}</b></p><p className="text soft">{chat.step || 'Читаю'}…</p></div></div>}
        <div ref={end} />
      </div>
      {data.telegram.bot && !data.telegram.linked && <a className="hint" href={data.me.owner ? '#links' : '#account'}><Icon n="send" />Писать {chat.name} из Telegram</a>}
      <form className="compose" onSubmit={e => { e.preventDefault(); go(text); }}><textarea ref={box} rows={1} value={text} maxLength={3000} aria-label="Сообщение" placeholder={`Напишите ${chat.name}`} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(text); } }} /><button className="go round" aria-label="Отправить" disabled={busy || !text.trim()}><Icon n="send" /></button><div className="tools"><a href="#new"><Icon n="plus" />Новое видео</a><a href="#company"><Icon n="company" />О компании</a></div></form>
    </section>
  </div>;
}
