import { PLANS } from '@/lib/plan-list';
import type { Trend } from '@/lib/trends';
import { Clip } from './clip';
import { FEATURES } from './features';
import { TopicForm } from './topic';
import { TryDemo } from './trydemo';
import { Word } from './ui';

const REEL: [string, string][] = [['sale', 'Почему скидка не экономит'], ['ants', 'Муравьи не стоят в пробках'], ['save', 'Как начать откладывать'], ['sleep', 'Телефон крадёт сон'], ['walk', 'Зачем ходить пешком'], ['steppe', 'Как жили в степи']];
const WORK: [string, string][] = [
  ['Отвечает клиентам', 'В WhatsApp, Telegram, Discord, Teams и на вашем сайте. На русском и казахском, в том числе ночью и в выходные.'],
  ['Записывает и принимает заказы', 'Видит свободное время и остатки, считает сумму, оформляет заказ, напоминает накануне и сообщает, что всё готово.'],
  ['Пишет документы', 'Коммерческие предложения, письма, вакансии, инструкции. Файл Word можно скачать и поправить.'],
  ['Думает над бизнесом', 'Каждое утро присылает сводку по клиентам. Изучает продажи и рынок в интернете, советует, что делать дальше. Считает программа, а не нейросеть.'],
  ['Следит за страницами', 'Проверяет цены конкурента или список тендеров по расписанию и говорит, что изменилось.'],
  ['Делает видео', 'Сценарий, рисованные сцены, голос и субтитры для TikTok и Reels.'],
];
const RULES: [string, string][] = [
  ['Не выдумывает цены', 'Перед отправкой программа сверяет суммы и проценты в ответе с вашими записями. Чего там нет, клиент не увидит.'],
  ['Работает, пока вы спите', 'Возвращается к клиенту с обещанным ответом, один раз напоминает о незаконченном заказе и ведёт журнал всего, что сделал сам.'],
  ['Зовёт вас, когда нужно', 'Жалоба, возврат денег или вопрос без ответа приходят вам. Диалог можно забрать себе в любой момент.'],
  ['Учится на ваших ответах', 'Если Crew чего-то не знает, вы отвечаете клиенту прямо из Telegram. Нажмёте «Запомнить», и в следующий раз он справится сам.'],
  ['Хранит внутреннее', 'Себестоимость и заметки для своих не попадают к клиентам: в разговоре с ними Crew их просто не видит.'],
];
const ASK: [string, string][] = [
  ['Сколько времени нужно на запуск?', 'Около 15 минут: расскажите о компании, добавьте цены и поставьте ссылку на чат в профиль. Программист не нужен.'],
  ['Работает ли он в WhatsApp и Instagram?', 'В WhatsApp да: нужен бизнес-аккаунт Meta и отдельный номер. В Instagram напрямую пока нет, но в профиль можно поставить ссылку на чат.'],
  ['Как оплатить?', 'Выберите тариф в кабинете, вы увидите реквизиты и номер заказа. Тариф включают после того, как увидят оплату. Он действует 30 дней и сам не продлевается.'],
  ['Клиент узнает, что это ИИ?', 'Да. Crew представляется ИИ-сотрудником. Прятать это нечестно, а клиенту важнее быстрый ответ.'],
  ['ИИ может ошибиться?', 'Может. Суммы проверяет программа, остальное зависит от ваших записей. Первые дни просматривайте диалоги и дополняйте записи.'],
];

export function Landing({ bot, trends }: { bot: boolean; trends: Trend[] }) {
  return <div className="land">
    <header className="top"><a href="/" className="logo" aria-label="Crewmater"><Word /></a><nav aria-label="Меню"><a href="#work">Что умеет</a><a href="#price">Цены</a><a href="/login">Войти</a><a className="btn main" href="/signup">Попробовать</a></nav></header>
    <main>
      <section className="hero"><h1><span>Crew отвечает клиентам.</span> <span>Вы занимаетесь делом.</span></h1><div><p>ИИ-сотрудник для небольшой компании. Работает круглосуточно: отвечает в чатах, записывает и принимает заказы, пишет документы, считает продажи и делает видео.</p><div className="row"><a className="btn main bigbtn" href="/signup">Попробовать бесплатно</a><a className="btn bigbtn" href="#price">Цены</a></div></div></section>
      <section id="edit" className="band" aria-label="Как это работает"><div className="wrap"><TryDemo /></div></section>
      <section id="work" className="wrap sect"><h2>Одна подписка, шесть обязанностей</h2><dl className="say">{WORK.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></section>
      <section className="wrap sect"><h2>Почему ему можно доверить клиентов</h2><dl className="say">{RULES.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></section>
      <section id="price" className="pricing"><div className="wrap"><h2>Цены</h2><div className="plans">{(['free', 'start', 'pro'] as const).map(id => <section key={id}><h3>{PLANS[id].name}</h3><p className="cost"><b>{PLANS[id].kzt.toLocaleString('ru-RU')} ₸</b>{id === 'free' ? ' без срока' : ' за 30 дней'}</p><ul>{FEATURES(id).map(f => <li key={f}>{f}</li>)}</ul><a className="btn main" href="/signup">{id === 'free' ? 'Начать бесплатно' : 'Выбрать'}</a></section>)}</div><p>Карту при регистрации не просим. Когда ответы на месяц заканчиваются, Crew продолжает принимать сообщения и телефоны.</p></div></section>
      <section className="reel" aria-label="Видео, которые делает Crew"><div className="wrap"><h2>А ещё он снимает видео для вашей рекламы</h2><p>Напишите тему, черновик будет примерно через минуту.{trends.length > 2 && ' Каждый день Crew сам предлагает темы, о которых сейчас читают.'}</p><TopicForm /></div><ul>{REEL.map(([n, t]) => <li key={n}><Clip name={n} label={t} /><p>«{t}»</p></li>)}</ul></section>
      {bot && <section className="wrap sect tele"><h2>Управляйте из Telegram</h2><p>Пишите Crew задачи прямо в мессенджере. Туда же приходят заявки, документы и черновики видео.</p></section>}
      <section className="wrap sect faq"><h2>Вопросы</h2><div>{ASK.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></section>
    </main>
    <footer className="wrap"><Word /><nav aria-label="Документы"><a href="/rules">Правила и данные</a><a href="/login">Войти</a></nav></footer>
  </div>;
}
