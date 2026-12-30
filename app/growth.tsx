'use client';
import { useCallback, useEffect, useState } from 'react';
import { send } from './data';
import { Orders } from './office';
import type { Growth as M } from '@/lib/growth';

type Row = { token: string; title: string; views: number; reports: number; off: boolean; who: string };
/** The owner's view: does the product work, in numbers one can show to an investor. */
export function Growth({ say }: { say: (s: string) => void }) {
  const [d, setD] = useState<{ m: M; shares: Row[] } & Parameters<typeof Orders>[0]['d'] | null>(null), load = useCallback(async () => { const r = await fetch('/api/growth').catch(() => null); if (r?.ok) setD(await r.json()); else say('Не удалось загрузить показатели'); }, [say]); useEffect(() => { load(); }, [load]);
  if (!d) return <p>Считаю показатели</p>; const m = d.m, p = (n: number | null) => n === null ? 'рано считать' : n + '%';
  const rows: [string, string, string][] = [
    ['Новых за неделю', `${m.week}${m.prevWeek ? `, неделей раньше ${m.prevWeek}` : ''}`, 'Растёт ли поток людей'],
    ['Активны за неделю', String(m.active), 'Кто дал Crew хотя бы одну задачу'],
    ['Сделали первое видео', p(m.activated), 'Ниже 60%: первый шаг слишком сложный'],
    ['Довели до финала', p(m.finished), 'Ниже 30%: качество черновика не устраивает'],
    ['Вернулись через неделю', m.back === null ? 'нужны люди старше 14 дней' : `${m.back}% из ${m.backOf}`, 'Главный показатель. Ниже 20%: рекламу не покупать'],
    ['Видео по ссылкам', `${m.shares}, просмотров ${m.views}`, 'Хотят ли люди показывать результат'],
    ['Пришли по чужой ссылке', String(m.fromLinks), 'Бесплатный рост: люди приводят людей'],
  ];
  const text = `Crewmater, ${new Date().toLocaleDateString('ru-RU')}\nАккаунтов: ${m.users}\n` + rows.map(([a, b]) => `${a}: ${b}`).join('\n') + `\nГотовых видео: ${m.finals}\nВыручка за 30 дней: ${d.money.month} ₸\nПлатящих: ${d.money.paying}, MRR ${d.money.mrr} ₸`;
  return <><header className="head"><div><h1>Рост</h1><p className="soft">Аккаунтов: {m.users}. Готовых видео у них: {m.finals}. Ваши собственные видео сюда не входят.</p></div><button onClick={() => navigator.clipboard.writeText(text).then(() => say('Показатели скопированы'), () => say('Не удалось скопировать'))}>Скопировать для инвестора</button></header>
    <Orders d={d} say={say} load={load} />
    <h2>Люди</h2>
    {m.users < 20 && <p className="note">Пока аккаунтов меньше 20, проценты ничего не доказывают. Сейчас важнее поговорить с каждым, кто пришёл.</p>}
    <table className="kpi"><thead><tr><th>Показатель</th><th>Сейчас</th><th>Как читать</th></tr></thead><tbody>{rows.map(([a, b, c]) => <tr key={a}><td>{a}</td><td><b>{b}</b></td><td className="soft">{c}</td></tr>)}</tbody></table>
    <p className="soft small">Границы в последней колонке взяты как ориентир, это не отраслевая норма. Учёт начался с этого обновления.</p>
    <section><h2>Видео по ссылкам</h2>{d.shares.length ? <ul className="rows">{d.shares.map(s => <li key={s.token} className={s.off ? 'off' : ''}><div><h3><a href={'/v/' + s.token} target="_blank" rel="noreferrer">{s.title}</a></h3><p className="small">{s.who}. Просмотров: {s.views}{!!s.reports && <span className="err">. Жалоб: {s.reports}</span>}{s.off && '. Ссылка закрыта'}</p></div><button onClick={async () => { await send('/api/v/' + s.token, { off: !s.off }, 'PATCH').catch(e => say((e as Error).message)); load(); }}>{s.off ? 'Открыть снова' : 'Закрыть ссылку'}</button></li>)}</ul> : <p className="soft">Пока никто не поделился. Кнопка есть на странице готового видео.</p>}</section></>;
}
