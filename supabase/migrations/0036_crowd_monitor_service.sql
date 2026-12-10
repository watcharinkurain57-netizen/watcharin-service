-- ============================================================================
-- 0036_crowd_monitor_service — ให้หลังบ้านร้าน (/shop/admin) เรียก crowd_monitor() ได้
--
-- เว็บจริงปิด workspace (INTERNAL_WORKSPACE_ENABLED=false) หน้า /crowd จึงเปิดไม่ได้
-- หลังบ้านร้านใช้ login Google + app_admins ของตัวเอง แล้วคุยกับฐานข้อมูลด้วย secret key (service_role)
-- ฟังก์ชันจึงยอมรับ: แอดมินที่ล็อกอิน (is_app_admin) หรือ service_role เท่านั้น · anon ยังเรียกไม่ได้
-- ============================================================================

create or replace function public.crowd_monitor_allowed()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.role() = 'service_role', false) or public.is_app_admin();
$$;
revoke all on function public.crowd_monitor_allowed() from public, anon;
grant execute on function public.crowd_monitor_allowed() to authenticated, service_role;

-- เปลี่ยนแค่บรรทัดเช็กสิทธิ์ ส่วนที่เหลือเหมือน 0035
do $$
declare src text;
begin
  select pg_get_functiondef('public.crowd_monitor(int)'::regprocedure) into src;
  src := replace(src, 'if not public.is_app_admin() then', 'if not public.crowd_monitor_allowed() then');
  execute src;
end $$;

revoke all on function public.crowd_monitor(int) from public, anon;
grant execute on function public.crowd_monitor(int) to authenticated, service_role;
