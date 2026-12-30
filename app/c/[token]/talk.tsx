'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Line } from '@/lib/desk';
import { Icon } from '../../ui';
export function Talk({ token, name, greeting }: { token: string; name: string; greeting: string }) {
  const K = 'sc-chat-' + token, [lines, setLines] = useState<Line[]>([]), [text, setText] = useState(''), [wait, setWait] = useState(''), [err, setErr] = useState(''), id = useRef(''), end = useRef<HTMLDivElement>(null);
  const call = useCallback(async (body: object) => { const r = await fetch('/api/c/' + token, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dialog: id.current, ...body }) }).catch(() => null), j = await r?.json().catch(() => null); if (!r?.ok) throw new Error(j?.error ?? 'Нет связи. Попробуйте ещё раз'); if (j.dialog) { id.current = j.dialog; try { localStorage.setItem(K, j.dialog); } catch {} } setLines(j.lines); }, [token, K]);
  useEffect(() => { try { id.current = localStorage.getItem(K) ?? ''; } catch {} if (id.current) call({}).catch(() => {}); const t = setInterval(() => { if (id.current && !document.hidden) call({}).catch(() => {}); }, 8000); return () => clearInterval(t); }, [call, K]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [lines.length, wait]);
  const send = async () => { const t = text.trim(); if (!t || wait) return; setWait(t); setText(''); setErr(''); try { await call({ text: t }); } catch (e) { setErr((e as Error).message); setText(t); } setWait(''); };
  return <main className="ctalk"><header><b>{name || 'Чат'}</b><span>Отвечает ИИ-сотрудник Crew</span></header>
    <div className="cfeed" aria-live="polite"><p className="cmsg">{greeting}</p>{lines.map((l, i) => <p key={i} className={'cmsg ' + l.who}>{l.who === 'human' && <b>Сотрудник</b>}{l.text}</p>)}{wait && <><p className="cmsg client">{wait}</p><p className="cmsg typing">Печатает…</p></>}{err && <p className="err" role="alert">{err}</p>}<div ref={end} /></div>
    <form onSubmit={e => { e.preventDefault(); send(); }}><textarea rows={1} maxLength={1000} value={text} aria-label="Сообщение" placeholder="Напишите сообщение" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} /><button className="go round" aria-label="Отправить" disabled={!text.trim() || !!wait}><Icon n="send" /></button></form>
    <p className="cfoot">Не пишите сюда номер карты, пароли и коды. Переписку видит компания. <a href="/" target="_blank" rel="noreferrer">Работает на Crewmater</a></p></main>;
}
