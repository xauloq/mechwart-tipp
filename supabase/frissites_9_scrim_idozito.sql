-- =====================================================================
--  MECHWART – 9. frissítés: a scrimek időzítője (percenként szól a „scrim” függvénynek)
--  ELŐTTE: Supabase → Integrations → Cron (pg_cron) és pg_net bekapcsolva,
--          a „scrim” Edge Function telepítve, a titkok beállítva (docs/scrim.md).
--  A SAJAT_TITOK helyére ugyanazt írd, amit a SCRIM_CRON_SECRET titokba!
-- =====================================================================
create extension if not exists pg_net;

select cron.unschedule('scrim-idozito') where exists (select 1 from cron.job where jobname = 'scrim-idozito');
select cron.schedule('scrim-idozito', '* * * * *', $$
  select net.http_post(
    url := 'https://xvcfchovpnblnnxwuoub.supabase.co/functions/v1/scrim?action=tick',
    headers := jsonb_build_object('x-cron-secret', 'SAJAT_TITOK', 'content-type', 'application/json'),
    body := '{}'::jsonb
  );
$$);

-- Kikapcsolás:  select cron.unschedule('scrim-idozito');
-- Mit csinált: select * from net._http_response order by created desc limit 10;
