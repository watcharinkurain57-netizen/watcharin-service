import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** รูปโพสต์ที่อัปโหลดจากหลังบ้าน — bucket เดียวกับรูปเมนู (public, 0025) โฟลเดอร์ content/ */
export const CONTENT_BUCKET = "shop-menu";

/** ลบรูปที่หลังบ้านอัปโหลดไว้ (รูปในโค้ดเว็บ /shop/content/… ไม่ยุ่ง) */
export async function removeUploaded(db: SupabaseClient, url: string) {
  const path = String(url ?? "").split(`/storage/v1/object/public/${CONTENT_BUCKET}/`)[1];
  if (path?.startsWith("content/")) await db.storage.from(CONTENT_BUCKET).remove([decodeURIComponent(path)]);
}
