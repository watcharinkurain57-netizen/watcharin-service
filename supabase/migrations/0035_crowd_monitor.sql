-- ============================================================================
-- 0035_crowd_monitor — หน้าตรวจระบบเก็บข้อมูล crowd (/crowd) สำหรับแอดมินเท่านั้น
--
-- ข้อมูลจริงอยู่ใน schema `crowd` ซึ่งปิดสนิท (ไม่เปิดผ่าน Data API, ไม่มีสิทธิ์ให้ anon/authenticated)
-- โค้ดตัวเก็บข้อมูลอยู่ใน repo crowd-data (private)
--
-- ช่องทางเดียวที่เปิดคือฟังก์ชันนี้:
--   - security definer เพื่ออ่าน crowd.* และ cron.job_run_details แทนผู้เรียก
--   - เช็ก public.is_app_admin() ทุกครั้ง ไม่ใช่แอดมิน = error ไม่คืนข้อมูลใดๆ
--   - anon เรียกไม่ได้เลย (revoke) · อ่านอย่างเดียว ไม่มีการเขียน
-- ============================================================================

create or replace function public.crowd_monitor(p_hours int default 48)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  h int := greatest(1, least(coalesce(p_hours, 48), 720));
begin
  if not public.is_app_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'generated_at', now(),
    'pending', (select count(*) from crowd.pending),
    'runs', coalesce((
      select jsonb_agg(r order by r.start_time desc) from (
        select j.jobname, d.status, d.start_time, d.end_time, left(d.return_message, 200) as message
        from cron.job_run_details d join cron.job j on j.jobid = d.jobid
        where j.jobname in ('crowd-fire', 'crowd-process')
        order by d.start_time desc limit 30
      ) r), '[]'::jsonb),
    'errors', coalesce((
      select jsonb_agg(e order by e.at desc) from (
        select at, coin, kind, status, message from crowd.run_log
        where at > now() - make_interval(hours => h)
        order by at desc limit 50
      ) e), '[]'::jsonb),
    'freshness', coalesce((
      select jsonb_agg(f order by f.coin) from (
        select o.coin, max(o.ts) as last_ts, max(o.inserted_at) as last_write,
               count(*) filter (where o.inserted_at > now() - interval '24 hours') as writes_24h
        from crowd.observations o group by o.coin
      ) f), '[]'::jsonb),
    'hourly', coalesce((
      select jsonb_agg(x order by x.ts desc, x.coin) from (
        select coin, ts, price, bn_retail_long_pct, bn_top_position_long_pct, bn_gap_pts, gate_gap_pts,
               funding_rate, fut_small_net_pct, fut_large_net_pct, fut_n_large
        from crowd.hourly where ts > now() - make_interval(hours => h)
      ) x), '[]'::jsonb)
  );
end $$;

revoke all on function public.crowd_monitor(int) from public, anon;
grant execute on function public.crowd_monitor(int) to authenticated;
