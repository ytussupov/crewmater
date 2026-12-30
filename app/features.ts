import { PLANS } from '@/lib/plan-list';
export const FEATURES = (id: keyof typeof PLANS) => { const p = PLANS[id]; return [`${p.replies.toLocaleString('ru-RU')} ответов клиентам в месяц`, `До ${p.videos} видео в сутки`, `Регулярных задач: ${p.tasks}`, `Документов: до ${p.papers.toLocaleString('ru-RU')}`]; };
