'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Chat } from './chat';
import { send, waits, type Act, type Data } from './data';
import { Account, People } from './people';
import { Brief, Links, Memory, Skills, Tasks, Usage, Videos } from './pages';
import { Orders } from './orders';
import { CompanyPage, Desk, Papers, PlanPage } from './office';
import { Growth } from './growth';
import { Finder, Pane, Rail, type Item } from './shell';
import { Icon, Mark } from './ui';
import { Work } from './work';

const NAV: Item[] = [['chat', 'Чат'], ['desk', 'Клиенты'], ['orders', 'Заказы'], ['docs', 'Документы'], ['company', 'Компания'], ['videos', 'Видео'], ['tasks', 'Расписание'], ['skills', 'Навыки'], ['memory', 'Видеоканал'], ['usage', 'Расходы'], ['plan', 'Тариф']];
const LINKS: Item = ['links', 'Сервисы'], ACCOUNT: Item = ['account', 'Аккаунт'], PEOPLE: Item = ['people', 'Пользователи'], GROWTH: Item = ['growth', 'Рост'];
const PAGES = [...NAV.map(n => n[0] as string), 'links', 'new', 'account', 'people', 'growth'];
const fromHash = () => { const h = location.hash.slice(1).split('/')[0]; return PAGES.includes(h) || /^[\w-]{8,40}$/.test(h) ? h : 'chat'; };

export default function Studio() {
  const [data, setData] = useState<Data | null>(null), [view, setView] = useState(''), [toast, setToast] = useState(''), [offline, setOffline] = useState(false), [menu, setMenu] = useState(false), [find, setFind] = useState(false);
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.code === 'KeyK') { e.preventDefault(); setFind(x => !x); } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  const cur = useRef(view); cur.current = view;
  // The screen lives in the address, so Back works and a page can be bookmarked.
  useEffect(() => { const f = () => { setView(fromHash()); setMenu(false); scrollTo(0, 0); }; f(); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const open = useCallback((v: string) => { location.hash = v; }, []);
  const load = useCallback(async () => {
    const v = cur.current; if (!v) return; const r = await fetch('/api/state?id=' + encodeURIComponent(v)).catch(() => null);
    if (r?.status === 401) return location.reload();
    setOffline(!r?.ok); if (r?.ok) { const d = await r.json() as Data; if (cur.current === v) setData(d); }
  }, []);
  const working = !!data?.projects.some(p => p.status === 'working') || !!data?.chat.busy;
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, working ? 1800 : 9000); return () => clearInterval(t); }, [load, view, working]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 5000); return () => clearTimeout(t); }, [toast]);
  const act: Act = useCallback(async (f, done) => { try { await f(); await load(); if (done) setToast(done); return true; } catch (e) { setToast((e as Error).message); await load(); return false; } }, [load]);
  if (!data) return <main className="boot"><Mark className="live" /><p>{offline ? 'Сервер не отвечает. Пробую ещё раз' : 'Открываю студию'}</p></main>;
  const docKey = location.hash;
  const p = data.project?.id === view ? data.project : null, ask = data.projects.filter(waits).length, on = PAGES.includes(view) && view !== 'new' ? view : 'videos', { owner } = data.me;
  const main: Item[] = NAV.slice(0, 7), more: Item[] = [...NAV.slice(7), ...(owner ? [LINKS] : []), ...(owner ? [GROWTH, PEOPLE] : [])], wide = view !== 'chat' && PAGES.includes(view) && view !== 'new';
  const link = ([k, t]: Item) => <a key={k} href={'#' + k} aria-current={on === k ? 'page' : undefined}><Icon n={k} /><span>{t}</span>{k === 'videos' && !!ask && <em aria-label={`Ждут вас: ${ask}`}>{ask}</em>}</a>;
  return <div className={'app' + (wide ? ' wide' : '')}>
    <Rail view={on} main={main} more={more} ask={ask} data={data} find={() => setFind(true)} />
    {!wide && <Pane data={data} view={view} />}
    {menu && <nav className="sheet" aria-label="Все разделы">{[...main, ...more, ACCOUNT].map(link)}<button onClick={() => { setMenu(false); setFind(true); }}><Icon n="search" />Поиск</button></nav>}
    {find && <Finder data={data} pages={[...main, ...more, ACCOUNT]} close={() => setFind(false)} />}
    <main className={view === 'chat' ? 'stage' : 'page'} key={view === 'chat' ? 'chat' : 'page'}>
      {view === 'chat' && <Chat data={data} open={open} act={act} />}
      {view === 'videos' && <Videos data={data} open={open} />}
      {view === 'new' && <Brief data={data} open={open} act={act} />}
      {view === 'tasks' && <Tasks data={data} open={open} act={act} />}
      {view === 'skills' && <Skills data={data} act={act} />}
      {view === 'links' && <Links data={data} act={act} />}
      {view === 'memory' && <Memory say={setToast} owner={data.me.owner} ch={data.channels[0]} act={act} />}
      {view === 'account' && <Account data={data} act={act} />}
      {view === 'people' && data.me.owner && <People say={setToast} />}
      {view === 'desk' && <Desk data={data} act={act} say={setToast} open={open} />}
      {view === 'orders' && <Orders data={data} act={act} open={open} />}
      {view === 'docs' && <Papers key={docKey} data={data} act={act} say={setToast} open={open} />}
      {view === 'company' && <CompanyPage data={data} act={act} />}
      {view === 'plan' && <PlanPage data={data} act={act} say={setToast} />}
      {view === 'growth' && owner && <Growth say={setToast} />}
      {view === 'usage' && <Usage data={data} />}
      {!PAGES.includes(view) && (p ? <Work key={p.id} p={p} onEvent={e => act(() => send(`/api/projects/${p.id}/events`, e))} onLang={l => act(async () => open((await send(`/api/projects/${p.id}/localize`, { lang: l })).id))} say={setToast} onShare={on => act(async () => { const r = await send(`/api/projects/${p.id}/share`, on ? {} : null, on ? 'POST' : 'DELETE'); if (on) await navigator.clipboard?.writeText(r.url).catch(() => {}); }, on ? 'Ссылка открыта и скопирована' : 'Ссылка закрыта')} onDelete={() => act(async () => { await send('/api/projects/' + p.id, null, 'DELETE'); open('videos'); }, 'Видео удалено')} /> : <p>Открываю видео</p>)}
    </main>
    <nav className="bar" aria-label="Быстрые разделы">{NAV.slice(0, 4).map(link)}<button aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon n={menu ? 'close' : 'more'} /><span>{menu ? 'Закрыть' : 'Ещё'}</span></button></nav>
    {(toast || offline) && <div className="toast" role="status">{toast || 'Нет связи с сервером, пробую ещё раз'}</div>}
  </div>;
}
