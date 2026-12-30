import { notFound } from 'next/navigation';
import { missingSetup } from '@/lib/config';
import { hello, openDesk } from '@/lib/desk';
import { Talk } from './talk';
export const dynamic = 'force-dynamic';
type P = { params: Promise<{ token: string }> };
const load = async (p: P['params']) => { const { token } = await p, o = missingSetup().length ? null : await openDesk(token); return o?.desk.on ? { token, name: o.name, greeting: o.desk.greeting || hello(o.name) } : null; };
export async function generateMetadata({ params }: P) { const v = await load(params); return { title: v ? `${v.name || 'Компания'}: чат` : 'Чат недоступен', robots: { index: false } }; }
export default async function Page({ params }: P) { const v = await load(params); if (!v) notFound(); return <Talk {...v} />; }
