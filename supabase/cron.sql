-- Background work: wakes Crew every 5 minutes. Free Vercel allows only one cron run a day.
-- Replace the address and run once in the SQL Editor. Running it again only updates the job.
-- No secret is needed: the address does nothing more than once in 4 minutes. With CRON_SECRET it can be called at any time.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('crewmater', '*/5 * * * *', $$
  select net.http_get(url := 'https://ВАШ-САЙТ.vercel.app/api/cron', timeout_milliseconds := 5000)
$$);
-- To stop: select cron.unschedule('crewmater');
