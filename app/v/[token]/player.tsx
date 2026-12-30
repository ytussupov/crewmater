'use client';
import { useState } from 'react';
const tell = (token: string, type: 'view' | 'report') => fetch('/api/v/' + token, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type }) }).catch(() => null);
export function Player({ token, title }: { token: string; title: string }) {
  const [seen, setSeen] = useState(false), [sent, setSent] = useState('');
  return <figure><video src={`/v/${token}/video`} poster={`/v/${token}/cover`} controls playsInline preload="metadata" aria-label={title} onPlay={() => { if (!seen) { setSeen(true); tell(token, 'view'); } }} />
    <figcaption><span>Сделано с помощью ИИ</span><button disabled={!!sent} onClick={async () => { const r = await tell(token, 'report'); setSent(r?.ok ? 'Жалоба отправлена' : 'Не отправилось, попробуйте позже'); }}>{sent || 'Пожаловаться'}</button></figcaption></figure>;
}
