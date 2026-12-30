import type { Trend } from '@/lib/trends';
const num = (n: number) => n.toLocaleString('ru-RU');
/** Topics people read about today, each with its source. */
export function Trends({ list, pick, busy }: { list: Trend[]; pick?: (t: Trend) => void; busy?: boolean }) {
  return <ul className="trends">{list.map(t => <li key={t.id}><h3>{t.title}</h3><p>{t.about}</p><div><span>{num(t.views)} чтений за день{t.rise !== null && t.rise >= 20 && <b> +{num(t.rise)}%</b>}</span><a href={t.url} target="_blank" rel="noreferrer">Источник</a></div>{pick ? <button disabled={busy} onClick={() => pick(t)}>Сделать видео</button> : <a className="btn" href={'/signup#t=' + encodeURIComponent(JSON.stringify([t.title, t.url]))}>Сделать видео</a>}</li>)}</ul>;
}
