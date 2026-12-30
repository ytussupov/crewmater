'use client';
import { useEffect, useRef, useState } from 'react';
import { Clip } from './clip';
import { send, statusOf, usd, waits, type Data } from './data';
import { Icon, Mark, type IconName } from './ui';

export type Item = [IconName, string];
export const signOut = () => send('/api/logout', {}).finally(() => { location.href = '/'; });
const PLACE = { chat: 'Написать Crew', videos: 'Все видео', tasks: 'Регулярные задачи', skills: 'Правила работы', links: 'Сервисы и Telegram', desk: 'Диалоги, заявки, бот', docs: 'Документы и таблицы', company: 'Что Crew знает о вас', plan: 'Оплата и лимиты', memory: 'Тон, голос, стиль', usage: 'Расходы за месяц', account: 'Пароль и Telegram', people: 'Кто пользуется сайтом', growth: 'Показатели и ссылки' } as Partial<Record<IconName, string>>;

/** A small menu beside the button that opened it. Closes on Escape, on a click elsewhere and after a choice. */
export function Pop({ label, trigger, children, className = '' }: { label: string; trigger: React.ReactNode; children: React.ReactNode; className?: string }) {
  const [on, setOn] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!on) return; const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOn(false); }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOn(false); box.current?.querySelector('button')?.focus(); } }; addEventListener('pointerdown', out); const shut = () => setOn(false); addEventListener('keydown', esc); addEventListener('hashchange', shut); return () => { removeEventListener('hashchange', shut); removeEventListener('pointerdown', out); removeEventListener('keydown', esc); }; }, [on]);
  return <div className={'popwrap ' + className} ref={box}><button className="railbtn" aria-label={label} aria-expanded={on} onClick={() => setOn(!on)}>{trigger}</button>{on && <div className="pop" onClick={e => { if ((e.target as HTMLElement).closest('a,button')) setOn(false); }}>{children}</div>}</div>;
}

export function Rail({ view, main, more, ask, data, find }: { view: string; main: Item[]; more: Item[]; ask: number; data: Data; find: () => void }) {
  const { me, budget: b } = data, one = ([k, t]: Item) => <a key={k} className="railbtn" href={'#' + k} aria-current={view === k ? 'page' : undefined}><span className="tick"><Icon n={k} />{k === 'videos' && !!ask && <em aria-label={`Ждут вас: ${ask}`}>{ask}</em>}</span>{t}</a>, extra = more.some(m => m[0] === view);
  return <nav className="rail" aria-label="Разделы"><a className="home" href="#chat" aria-label="Crewmater"><Mark /></a>{main.map(one)}<hr />
    <Pop label="Ещё" className={extra ? 'on' : ''} trigger={<><span className="tick"><Icon n="dots" /></span>Ещё</>}>{more.map(([k, t]) => <a key={k} href={'#' + k}><Icon n={k} />{t}</a>)}</Pop>
    <div className="railend"><button className="railbtn" onClick={find} aria-label="Поиск" title="Поиск, ⌘K"><span className="tick"><Icon n="search" /></span></button>
      <Pop label="Профиль" className="up" trigger={<span className="me">{(me.owner ? 'В' : me.email[0] ?? 'Я').toUpperCase()}</span>}><p className="who"><b>{me.owner ? 'Владелец сайта' : me.email}</b></p><a className="left" href="#usage"><span>{me.owner ? 'Расходы за месяц' : 'Запас ИИ на месяц'}</span><span>{usd(b.month)} из {usd(b.monthly)}</span><span className="meter"><i style={{ width: Math.min(100, b.month / (b.monthly || 1) * 100) + '%' }} /></span></a><a href="#account"><Icon n="account" />Аккаунт</a><a href="#plan"><Icon n="plan" />Тариф</a><hr /><button onClick={signOut}><Icon n="exit" />Выйти</button></Pop></div></nav>;
}

/** The second column: Crew himself, then what needs a decision, then everything recent. */
export function Pane({ data, view }: { data: Data; view: string }) {
  const l = data.projects, ask = l.filter(waits), rest = l.filter(x => !waits(x)).slice(0, 15);
  const row = (x: typeof l[0]) => <a key={x.id} href={'#' + x.id} aria-current={x.id === view ? 'page' : undefined}><b>{x.title}</b><span className={'st ' + (waits(x) ? 'ask' : x.status === 'working' ? 'run' : 'done')}>{statusOf(x)}</span></a>;
  return <aside className="pane" aria-label="Чат и видео"><a className="kat" href="#chat" aria-current={view === 'chat' ? 'page' : undefined}><span className="ava"><Mark /></span>Написать Crew</a>
    <a className="btn go" href="#new"><Icon n="plus" />Новое видео</a>
    {!l.length && <div className="how1"><Fan names={['walk', 'base', 'steppe']} /><p><b>Как это работает</b>Вы ставите задачу словами. Crew делает, показывает и ждёт вашего решения там, где это важно.</p></div>}
    {!!ask.length && <section><h2>Ждут вас</h2>{ask.map(row)}</section>}{!!rest.length && <section><h2>Недавние</h2>{rest.map(row)}</section>}</aside>;
}

export const Fan = ({ names }: { names: string[] }) => <div className="fan" aria-hidden="true">{names.map(n => <Clip key={n} name={n} />)}</div>;
/** An empty section: what it is for, one button, a few ready starts, real scenes beside it. */
export function Start({ title, text, button, go, chips, pick, scenes }: { title: string; text: string; button: string; go: () => void; chips: string[]; pick: (i: number) => void; scenes: string[] }) {
  return <section className="begin"><div><h1>{title}</h1><p>{text}</p><button className="go" onClick={go}><Icon n="plus" />{button}</button><h2>Начать с готового</h2><div className="chips">{chips.map((c, i) => <button key={c} onClick={() => pick(i)}>{c}</button>)}</div></div><Fan names={scenes} /></section>;
}

export function Finder({ data, pages, close }: { data: Data; pages: Item[]; close: () => void }) {
  const [q, setQ] = useState(''), [at, setAt] = useState(0), dlg = useRef<HTMLDialogElement>(null), norm = (s: string) => s.toLowerCase().replaceAll('ё', 'е');
  useEffect(() => { dlg.current?.showModal(); }, []);
  const all = [{ id: 'new', icon: 'plus' as IconName, t: 'Новое видео', s: '', g: 'Действия' }, ...pages.map(([k, t]) => ({ id: k as string, icon: k, t, s: PLACE[k] ?? '', g: 'Перейти' })), ...data.projects.map(p => ({ id: p.id, icon: 'play' as IconName, t: p.title, s: statusOf(p), g: 'Видео' }))];
  const hit = all.filter(x => norm(x.t + ' ' + x.s).includes(norm(q.trim()))).slice(0, 40), i = Math.min(at, hit.length - 1), go = (id?: string) => { if (!id) return; location.hash = id; close(); };
  useEffect(() => { dlg.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [i]);
  return <dialog ref={dlg} className="finder" aria-label="Поиск" onClose={close} onClick={e => { if (e.target === e.currentTarget) close(); }}><div>
    <label className="hide" htmlFor="find">Найти видео или раздел</label><input id="find" role="combobox" aria-expanded="true" aria-controls="found" aria-activedescendant={hit[i] && 'f-' + hit[i].id} autoFocus autoComplete="off" value={q} placeholder="Найти видео или раздел" onChange={e => { setQ(e.target.value); setAt(0); }} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(hit.length - 1, i + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, i - 1)); } else if (e.key === 'Enter') { e.preventDefault(); go(hit[i]?.id); } }} />
    <ul id="found" role="listbox" aria-label="Результаты">{hit.map((x, k) => <li key={x.id} role="presentation">{x.g !== hit[k - 1]?.g && <h2>{x.g}</h2>}<button id={'f-' + x.id} role="option" tabIndex={-1} aria-selected={k === i} onMouseMove={() => setAt(k)} onClick={() => go(x.id)}><Icon n={x.icon} /><span>{x.t}</span><em>{x.s}</em></button></li>)}</ul>{!hit.length && <p className="soft">Ничего не нашлось. Попробуйте другое слово.</p>}
    <p className="keys"><kbd>↑</kbd><kbd>↓</kbd> выбрать <kbd>Enter</kbd> открыть <kbd>Esc</kbd> закрыть</p></div></dialog>;
}
