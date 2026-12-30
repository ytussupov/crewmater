'use client';
import { useState } from 'react';
import { TOPIC } from './entry';
import { Icon } from './ui';
const TRY = ['Почему мы скупаем лишнее на скидках', 'Как перестать листать ленту перед сном', 'Зачем муравьям пробки'];
export function TopicForm({ from, inside }: { from?: string; inside?: boolean }) {
  const [t, setT] = useState('');
  return <form className="topic" onSubmit={e => { e.preventDefault(); try { if (t.trim()) localStorage.setItem(TOPIC, t.trim().slice(0, 500)); } catch {} location.href = inside ? '/' : '/signup' + (from ? '?from=' + from : ''); }}>
    <label className="hide" htmlFor="topic">О чём видео</label><div className="ask-box"><input id="topic" value={t} maxLength={500} placeholder="О чём видео?" onChange={e => setT(e.target.value)} /><button className="main">Сделать черновик</button></div>
    <div className="try">{TRY.map(x => <button type="button" key={x} onClick={() => { setT(x); document.getElementById('topic')?.focus(); }}><Icon n="plus" />{x}</button>)}</div></form>;
}
