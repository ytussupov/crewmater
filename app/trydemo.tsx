'use client';
import { useState } from 'react';
import { Clip } from './clip';
import { Icon, Mark, type IconName } from './ui';

type Say = [boolean, string];
const EDITS: { ask: string; done: string; clip: string; alt: string }[] = [
  { ask: 'Пусть он бежит, а не стоит', done: 'Теперь бежит. Остальные шесть сцен не трогал.', clip: 'run', alt: 'Герой бежит по ночному городу с ноутбуком' },
  { ask: 'Добавь плашку «Осталось 2 часа»', done: 'Плашка появляется вместе с голосом.', clip: 'label', alt: 'Герой бежит, над ним плашка «Осталось 2 часа»' },
  { ask: 'Лучше покажи переписку с начальником', done: 'Заменил кадр на переписку: три сообщения по очереди.', clip: 'chat', alt: 'Переписка с начальником про отчёт' },
];
/** An invented bakery. The answers follow the real rules: a price from the notes, no made-up discount, a contact goes to the boss. */
const SHOP: { ask: string; answer: string; boss: string }[] = [
  { ask: 'Сколько стоит медовый торт?', answer: 'Медовый торт стоит 8500 ₸ за килограмм. На какой день он вам нужен?', boss: 'Ответил сам, по записи «Цены»' },
  { ask: 'На субботу. А скидку сделаете?', answer: 'Про скидку уточню у коллеги, вам ответят здесь. Оставьте, пожалуйста, имя и телефон.', boss: 'Скидок в записях нет. Позвал вас' },
  { ask: 'Аида, 8 701 222 33 44', answer: 'Спасибо, Аида! Передал заявку: медовый торт на субботу. С вами свяжутся, чтобы подтвердить.', boss: 'Новая заявка: Аида, +7 701 222 33 44. Торт на субботу' },
];
const PAPER: Say[] = [[false, 'Напиши коммерческое предложение кафе «Арбат» на поставку хлеба'], [true, 'Готово, документ ниже. Цены взял из ваших записей. Срок поставки отметил скобками: вы его не называли.']];

/** The product window. Customers and video can be tried: the visitor sends the next message. Clips are real output, rendered in advance. */
export function TryDemo() {
  const [tab, setTab] = useState<'desk' | 'docs' | 'video'>('desk'), [k, setK] = useState(0), [n, setN] = useState(0), last = EDITS[n - 1];
  const tabs: [typeof tab, IconName, string][] = [['desk', 'desk', 'Отвечает клиентам'], ['docs', 'docs', 'Пишет документы'], ['video', 'videos', 'Делает видео']];
  const step = tab === 'desk' ? SHOP[k]?.ask : tab === 'video' ? EDITS[n]?.ask : null, talk: Say[] = tab === 'docs' ? PAPER : tab === 'video' ? [[true, 'Черновик готов. Третья сцена: он садится за отчёт поздно вечером. Что поправить?'], ...EDITS.slice(0, n).flatMap(e => [[false, e.ask], [true, e.done]] as Say[])] : [[true, 'Здравствуйте! Я Crew, ИИ-сотрудник пекарни. Чем помочь?'], ...SHOP.slice(0, k).flatMap(e => [[false, e.ask], [true, e.answer]] as Say[])];
  const next = () => tab === 'desk' ? setK(k + 1) : setN(n + 1), again = () => tab === 'desk' ? setK(0) : setN(0);
  return <div className="win"><div className="winhead"><b>Crew</b><div className="wintabs">{tabs.map(([k, i, t]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}><Icon n={i} />{t}</button>)}</div></div>
    <div className="winbody"><div className="trychat"><ol aria-live="polite">{talk.map((s, i) => <li key={tab + i} className={'line' + (s[0] ? ' bot' : '')}><span className="ava">{s[0] ? <Mark /> : tab === 'desk' ? 'К' : 'Вы'}</span><div><p className="by"><b>{s[0] ? 'Crew' : tab === 'desk' ? 'Клиент' : 'Вы'}</b></p><p>{s[1]}</p></div></li>)}</ol>
      {tab === 'docs' ? null : step ? <div><p className="tip1">{tab === 'desk' ? 'Попробуйте: напишите Crew как клиент' : 'Попробуйте: отправьте Crew эту правку'}</p><button className="trysend" onClick={next}><span>{step}</span><i><Icon n="send" /></i><em className="hide">Отправить</em></button></div> : <button onClick={again}>Показать сначала</button>}
    </div>{tab === 'video' ? <Clip name={last?.clip ?? 'base'} label={last?.alt ?? 'Герой стоит с ноутбуком в ночном городе'} /> : tab === 'docs' ? <div className="page1" aria-label="Пример документа"><h3>Коммерческое предложение</h3><p>Для кафе «Арбат»</p><table><tbody><tr><th>Хлеб</th><th>Цена</th></tr><tr><td>Тартин</td><td>900 ₸</td></tr><tr><td>Багет</td><td>450 ₸</td></tr><tr><td>Чиабатта</td><td>500 ₸</td></tr></tbody></table><p>Доставка каждое утро к <mark>[время]</mark>.</p><p>Пекарня «Нан»</p></div> : <div className="boss" aria-live="polite"><h3>Что видите вы</h3>{SHOP.slice(0, k).map((e, i) => <p key={i} className={i === 2 ? 'hot' : ''}>{e.boss}</p>)}{!k && <p className="soft">Пока ничего. Crew не беспокоит вас без причины.</p>}</div>}</div><p className="winfoot">Это пример с выдуманной пекарней.</p></div>;
}
