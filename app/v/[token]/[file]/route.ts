import { cfg, missingSetup } from '@/lib/config';
import { fileOf, openShare } from '@/lib/share';
import { store } from '@/lib/store';
import { as } from '@/lib/tenant';
/** The files of a shared video, and only these two. In production this is a redirect to a short-lived link. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; file: string }> }) {
  const { token, file } = await params, no = () => new Response('Not found', { status: 404 }); if (missingSetup().length || (file !== 'video' && file !== 'cover')) return no();
  const o = await openShare(token), url = o && await fileOf(o, file); if (!url) return no();
  if (cfg.onVercel || url.startsWith('https:')) return new Response(null, { status: 302, headers: { location: url, 'cache-control': 'private, max-age=600' } });
  const k = file === 'video' ? o.project.out.final! : o.project.out.cover!; return new Response(new Uint8Array(await as(o.who, () => store().getFile(k))), { headers: { 'content-type': file === 'video' ? 'video/mp4' : 'image/jpeg' } });
}
