import '@fontsource/golos-text/400.css'; import '@fontsource/golos-text/500.css'; import '@fontsource/golos-text/600.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
export const metadata: Metadata = { title: 'Crewmater: ИИ-сотрудник, который отвечает клиентам', description: 'Crew отвечает клиентам в WhatsApp, Telegram, Discord, Teams и на сайте, собирает заявки, пишет документы, считает продажи и делает видео.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="ru"><body>{children}</body></html>; }
