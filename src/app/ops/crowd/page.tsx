import type { Metadata } from "next";
import { CrowdMonitorView, type Monitor } from "@/components/crowd/CrowdMonitorView";
import { opsAuthorized } from "@/lib/ops/ops.server";
import { shopDb } from "@/lib/shop/shop.server";

export const metadata: Metadata = {
  title: "ระบบเก็บข้อมูล Crowd",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const GOOGLE_RESULT: Record<string, string> = {
  denied: "บัญชีนี้ไม่ใช่แอดมินของเว็บ",
  cancelled: "ยกเลิกการเข้าระบบ",
  failed: "เข้าระบบไม่สำเร็จ ลองอีกครั้ง",
};

/**
 * /ops/crowd — สถานะระบบเก็บข้อมูล crowd (repo crowd-data) ของเจ้าของเว็บ
 * เข้าด้วย Google + app_admins เท่านั้น (ดู src/lib/ops/ops.server.ts) · ไม่เกี่ยวกับหลังบ้านร้าน
 */
export default async function OpsCrowdPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const { google } = await searchParams;

  if (!(await opsAuthorized())) {
    const note = google ? GOOGLE_RESULT[google] : undefined;
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center sm:px-8">
        <h1 className="text-2xl font-bold">ระบบเก็บข้อมูล Crowd</h1>
        <p className="mt-2 text-[0.92rem] text-ink-muted">เฉพาะบัญชี Google ที่เป็นแอดมินของเว็บ · เครื่องนี้จะจำไว้ 7 วัน</p>
        {note && (
          <p role="alert" className="mt-6 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-[0.9rem] text-red-300">
            {note}
          </p>
        )}
        <a
          href="/api/ops/google"
          className="mt-8 inline-block rounded-full bg-brand-500 px-6 py-3 font-bold text-brand-950 transition-colors hover:bg-brand-400"
        >
          เข้าสู่ระบบด้วย Google
        </a>
      </div>
    );
  }

  const db = shopDb();
  const res = db ? await db.rpc("crowd_monitor", { p_hours: 48 }) : null;
  if (res?.error) console.error("[ops] crowd_monitor:", res.error.message);
  const m = (res?.data as Monitor | null) ?? null;
  const error = !db ? "ยังไม่ได้ตั้งฐานข้อมูล" : res?.error ? "อ่านข้อมูลไม่ได้" : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight">ระบบเก็บข้อมูล Crowd</h1>
          <p className="mt-2 max-w-[62ch] text-[0.92rem] text-ink-muted">
            ดึงข้อมูลสาธารณะจาก Binance และ Gate.io ทุกชั่วโมง (นาทีที่ 2 UTC) · เวลาในหน้านี้เป็นเวลาไทย
          </p>
        </div>
        <form method="post" action="/ops/signout">
          <button className="rounded-full border border-line px-4 py-2 text-[0.85rem] font-bold text-ink-muted hover:border-brand-500">
            ออกจากระบบ
          </button>
        </form>
      </div>
      <CrowdMonitorView m={m} error={error} />
    </div>
  );
}
