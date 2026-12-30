import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { missingSetup } from '@/lib/config';
import { me } from '@/lib/server';
import { openShare } from '@/lib/share';
import { TopicForm } from '../../topic';
import { Word } from '../../ui';
import { Player } from './player';
export const dynamic = 'force-dynamic';
type P = { params: Promise<{ token: string }> };
const load = async (p: P['params']) => { const { token } = await p, o = missingSetup().length ? null : await openShare(token); return o && { token, title: o.project.script!.title, about: o.project.script!.description }; };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const v = await load(params); if (!v) return { title: 'Видео недоступно, Crewmater' }; const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return { title: `${v.title}, Crewmater`, description: v.about, robots: { index: false }, ...(site ? { metadataBase: new URL('https://' + site) } : {}), openGraph: { type: 'video.other', title: v.title, description: v.about, siteName: 'Crewmater', images: [{ url: `/v/${v.token}/cover`, width: 1080, height: 1920 }], videos: [{ url: `/v/${v.token}/video`, type: 'video/mp4', width: 1080, height: 1920 }] }, twitter: { card: 'summary_large_image' } };
}
export default async function Page({ params }: P) {
  const v = await load(params); if (!v) notFound(); const inside = !!await me();
  return <div className="land watch"><header className="top"><a href="/" className="logo" aria-label="Crewmater"><Word /></a><nav aria-label="Меню"><a href="/">Что это</a><a className="btn main" href={inside ? '/' : '/signup?from=' + v.token}>{inside ? 'Открыть студию' : 'Создать аккаунт'}</a></nav></header>
    <main className="wrap"><Player token={v.token} title={v.title} /><div><h1>{v.title}</h1>{v.about && <p className="about">{v.about}</p>}<section className="own"><h2>Сделайте своё</h2><p>Это видео собрал ИИ-напарник Crew: написал, нарисовал и озвучил. Напишите свою тему, и черновик будет примерно через минуту. Это бесплатно.</p><TopicForm from={v.token} inside={inside} /></section></div></main></div>;
}
