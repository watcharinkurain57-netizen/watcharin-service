-- ============================================================================
-- 0037_ops_sessions — หน้าส่วนตัวของเจ้าของเว็บ (/ops/*) แยกจากหลังบ้านร้าน
--
-- เข้าได้ทางเดียว: Google → ต้องอยู่ใน app_admins (ไม่มีลิงก์ไลน์)
-- เก็บแค่ sha256 ของคุกกี้ · อายุ 7 วัน · เช็ก app_admins ซ้ำทุกครั้งที่เปิดหน้า
-- ไม่มี policy: อ่าน/เขียนได้จากฝั่ง server (service role) เท่านั้น
-- ============================================================================

create table if not exists public.ops_sessions (
  id         uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id    uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists ops_sessions_expires on public.ops_sessions (expires_at);

alter table public.ops_sessions enable row level security;
revoke all on public.ops_sessions from public, anon, authenticated;
