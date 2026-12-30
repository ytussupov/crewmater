'use client';
import { useEffect, useRef } from 'react';
/** A real scene drawn by Crewmater. Plays only while it is on screen, and not at all when the person asked for less motion. */
export function Clip({ name, label, className }: { name: string; label?: string; className?: string }) {
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = v.current!; if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) el.play().catch(() => {}); else el.pause(); }, { threshold: .2 }); o.observe(el); return () => o.disconnect();
  }, [name]);
  return <video key={name} ref={v} className={'clip ' + (className ?? '')} src={`/scenes/${name}.mp4`} poster={`/scenes/${name}.jpg`} muted loop playsInline preload="none" {...(label ? { 'aria-label': label } : { 'aria-hidden': true })} tabIndex={-1} />;
}
