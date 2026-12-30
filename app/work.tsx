'use client';
import { useEffect, useRef, useState } from 'react';
import type { AssetType, Lang, Scene, State, UserEvent } from '@/lib/types';
import { LANG, TYPE, usd, type Full } from './data';
import { Icon } from './ui';

const STEPS: [State, string][] = [['IDLE', 'Задача'], ['RESEARCH_SCRIPT', 'Сценарий'], ['STORYBOARD_JSON', 'Раскадровка'], ['DRAFT_PREVIEW', 'Черновик'], ['FINAL_RENDER', 'Финал'], ['READY', 'Готово']];

export function Work({ p, onShare, onEvent, onLang, say, onDelete }: { onDelete: () => Promise<boolean>; p: Full; onEvent: (e: UserEvent) => Promise<boolean>; onShare: (on: boolean) => Promise<boolean>; onLang: (l: Lang) => Promise<boolean>; say: (s: string) => void }) {
  const [busy, setBusy] = useState(false), [sure, setSure] = useState(false), idx = STEPS.findIndex(s => s[0] === p.state), can = p.state === 'DRAFT_PREVIEW' && p.status !== 'working' && !busy;
  const go = async (f: Promise<boolean>) => { setBusy(true); await f; setBusy(false); setSure(false); }, ev = (e: UserEvent) => go(onEvent(e));
  // Signed links change on every poll: keep the first link for a file, or the player would restart.
  const links = useRef<Record<string, string>>({}), keep = (k?: string | null, u?: string | null) => k && u ? links.current[k] ??= u : undefined;
  const final = p.state === 'READY', video = final ? keep(p.out.final, p.urls.final) : keep(p.out.draft, p.urls.draft);
  const more = p.log.length - 6, q = p.quote, post = p.script && [p.script.title, p.script.description, p.script.hashtags.map(h => '#' + h.replace(/^#/, '')).join(' ')].filter(Boolean).join('\n\n');
  return <><header className="head"><h1>{p.script?.title ?? p.brief.topic ?? 'Новое видео'}</h1><button className={sure ? 'bad' : ''} disabled={busy} onBlur={() => setSure(false)} onClick={() => sure ? go(onDelete()) : setSure(true)}>{sure ? 'Точно удалить?' : 'Удалить видео'}</button></header>
    <ol className="steps">{STEPS.map(([s, t], i) => <li key={s} className={i < idx || final ? 'ok' : i === idx ? 'now' : ''}>{t}</li>)}</ol>
    <div className="cols"><div>
      <div className="log" aria-live="polite">{more > 0 && <details><summary>Раньше: {more}</summary><div className="log">{p.log.slice(0, more).map(m => <div key={m.id} className={'msg ' + m.who}>{m.text}</div>)}</div></details>}{p.log.slice(-6).map(m => <div key={m.id} className={'msg ' + m.who}>{m.text}</div>)}
        {p.status === 'working' && <div className="msg live">{p.step || 'Начинаю'}</div>}
        {p.status === 'error' && <div className="row"><button className="main" disabled={busy} onClick={() => ev({ type: 'RETRY' })}>Попробовать ещё раз</button></div>}</div>
      {p.script && p.state === 'DRAFT_PREVIEW' && <><h2>Первая фраза</h2><div className="hooks">{p.script.hooks.map((h, i) => <button key={i} disabled={!can} aria-pressed={i === p.script!.chosen} onClick={() => i !== p.script!.chosen && ev({ type: 'PICK_HOOK', index: i })}><span><b>{h.angle}</b>{h.text}</span></button>)}</div></>}
      {p.state === 'DRAFT_PREVIEW' && <h2 style={{ marginBottom: 12 }}>Сцены</h2>}
      {p.state === 'DRAFT_PREVIEW' && p.scenes.map((s, i) => <SceneRow key={s.id} s={s} i={i} pic={keep(s.visual?.key, p.urls.thumbs[i])} can={can} ev={ev} />)}
      {final && p.script && <><h2>Для публикации</h2><textarea readOnly value={post || ''} aria-label="Текст поста" style={{ margin: '12px 0' }} /><div className="row"><button onClick={() => navigator.clipboard.writeText(post || '').then(() => say('Скопировано'), () => say('Скопируйте текст вручную'))}>Скопировать</button><a className="btn" href={p.urls.dlCover}>Обложка</a><a className="btn" href={p.urls.srt}>Субтитры .srt</a></div>
        {p.script.titles.length > 0 && <p style={{ marginTop: 14 }}><b>Другие заголовки:</b> {p.script.titles.join(' / ')}</p>}
        <h2 style={{ margin: '28px 0 10px' }}>Версия на другом языке</h2><p className="soft small" style={{ marginBottom: 10 }}>Кадры и AI-клип возьмём те же. Платить нужно только за перевод и голос.</p><div className="row">{(Object.keys(LANG) as Lang[]).filter(l => l !== p.brief.lang).map(l => <button key={l} disabled={busy} onClick={() => go(onLang(l))}>{LANG[l]}</button>)}<button disabled={busy} onClick={() => ev({ type: 'REOPEN' })}>Вернуть в правку</button></div>
        {p.scenes.some(s => s.visual?.credit) && <p className="small soft" style={{ marginTop: 18 }}>Сток: {[...new Set(p.scenes.map(s => s.visual?.credit).filter(Boolean))].join(', ')}</p>}</>}
    </div>
    <aside className="view">{video ? <video key={video} src={video} controls playsInline preload="metadata" /> : <div className="hold">{p.step || 'Здесь появится черновик'}</div>}
      {final && <><a className="btn main" href={p.urls.dlFinal}>Скачать MP4</a>{p.link ? <div className="linked"><input readOnly value={p.link.url} aria-label="Публичная ссылка" onFocus={e => e.target.select()} /><p className="small soft">Видео видно всем, у кого есть ссылка. Просмотров: {p.link.views}.</p><div className="row"><button onClick={() => navigator.clipboard.writeText(p.link!.url).then(() => say('Ссылка скопирована'), () => say('Скопируйте ссылку вручную'))}>Скопировать</button><button disabled={busy} onClick={() => go(onShare(false))}>Закрыть доступ</button></div></div> : <button disabled={busy} onClick={() => go(onShare(true))}><Icon n="share" />Поделиться ссылкой</button>}<p className="small soft">Потрачено {usd(p.spent)}. При публикации включите отметку об ИИ-контенте.</p></>}
      {q && !final && <div className="approve"><h3>Финальный рендер</h3><dl>{q.items.map(x => <div key={x.label} style={{ display: 'contents' }}><dt>{x.label}</dt><dd>{usd(x.usd)}</dd></div>)}<dt className="sum">Итого</dt><dd className="sum">{usd(q.usd)}</dd></dl>{q.warnings.map(w => <p key={w} className="small">{w}</p>)}{q.warnings.some(w => w.includes('голос заново')) && <button disabled={!can} onClick={() => ev({ type: 'REVOICE' })}>Записать голос заново</button>}<button className="main" disabled={!can} onClick={() => ev({ type: 'APPROVE', hash: q.hash })}>Утвердить и собрать</button></div>}
      {p.state === 'FINAL_RENDER' && <button disabled={busy} onClick={() => ev({ type: 'CANCEL' })}>Остановить финал</button>}
    </aside></div></>;
}

function SceneRow({ s, i, pic, can, ev }: { s: Scene; i: number; pic?: string; can: boolean; ev: (e: UserEvent) => void }) {
  const [text, setText] = useState(s.text), [prompt, setPrompt] = useState(s.type === 'story' ? '' : s.prompt), [type, setType] = useState(s.type), [note, setNote] = useState('');
  useEffect(() => setText(s.text), [s.text]); useEffect(() => setPrompt(s.type === 'story' ? '' : s.prompt), [s.prompt, s.type, s.stage]); useEffect(() => setType(s.type), [s.type]);
  return <section className="scene" aria-label={`Сцена ${i + 1}`}>{pic && s.visual?.kind === 'video' ? <video className="pic" src={pic} muted playsInline preload="metadata" /> : pic ? <img className="pic" src={pic} alt="" /> : <div className="pic" />}
    <div><p className="small soft">{i + 1}. {TYPE[s.type]}, {s.start.toFixed(1)}–{(s.start + s.seconds).toFixed(1)} сек</p>
      <textarea value={text} maxLength={220} disabled={!can} aria-label={`Текст сцены ${i + 1}`} onChange={e => setText(e.target.value)} />
      <div className="row">{text.trim() !== s.text && <button className="main" disabled={!can || !text.trim()} onClick={() => ev({ type: 'EDIT_TEXT', sceneId: s.id, text })}>Сохранить текст</button>}<button disabled={!can} onClick={() => ev({ type: 'NEW_VISUAL', sceneId: s.id })}>Другой кадр</button></div>
      <details><summary>Ещё правки</summary><div style={{ display: 'grid', gap: 10 }}>
        <label>{type === 'story' ? 'Что показать' : 'Что показать, лучше на английском'}<textarea value={prompt} placeholder={type === 'story' ? 'Герой бежит по улице с ноутбуком, плашка «Опоздал»' : undefined} maxLength={600} disabled={!can} onChange={e => setPrompt(e.target.value)} /></label>
        <div className="row"><select value={type} disabled={!can} aria-label="Тип кадра" onChange={e => setType(e.target.value as AssetType)}>{(Object.keys(TYPE) as AssetType[]).filter(t => t !== 'ai_video_hook' || i === 0).map(t => <option key={t} value={t}>{TYPE[t]}</option>)}</select><button disabled={!can} onClick={() => ev({ type: 'EDIT_VISUAL', sceneId: s.id, assetType: type, prompt })}>Заменить картинку</button></div>
        <label>Пожелание к тексту<input value={note} maxLength={300} disabled={!can} placeholder="короче и с юмором" onChange={e => setNote(e.target.value)} /></label><div className="row"><button disabled={!can} onClick={() => ev({ type: 'REWRITE', sceneId: s.id, note })}>Переписать с ИИ</button></div>
      </div></details></div></section>;
}
