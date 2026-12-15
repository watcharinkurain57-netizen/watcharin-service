import type { SupabaseClient } from "@supabase/supabase-js";
import { UUID_RE, adminGuard, badRequest, json, readJson } from "@/lib/shop/admin.server";
import { CONTENT_COLS, bkkDay, daysBetween, isDay, readContentFields } from "@/lib/shop/content";
import { removeUploaded } from "@/lib/shop/content.server";

/**
 * ปฏิทินคอนเทนต์ไลน์ (0038)
 * GET    ?from=&to=                     → โพสต์ในช่วงวันนั้น (ไม่เกิน 62 วัน) + คลังไอเดีย + โพสต์วันนี้/พรุ่งนี้
 * POST   { title, post_date?, …, shift? } → เพิ่มโพสต์ · shift = เลื่อนโพสต์ที่ยังไม่ลงตั้งแต่วันนั้นออกไป 1 วันก่อน
 * POST   { action: "shift", from, days } → เลื่อนโพสต์ที่ยังไม่ลงตั้งแต่วันนั้น ±days วัน
 * PATCH  { id, …ช่องที่แก้, shift? }     → แก้ / ย้ายวัน (post_date null = กลับเข้าคลังไอเดีย) / status "posted" = ลงแล้ว
 * DELETE ?id=                           → ลบ (รูปที่อัปโหลดไว้ลบด้วย)
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function dbError(where: string, e: { message: string }) {
  console.error(`[shop] admin content ${where}:`, e.message);
  return json({ error: "บันทึกไม่สำเร็จ ลองอีกครั้ง" }, 500);
}

async function shift(db: SupabaseClient, from: string, days: number): Promise<number | { message: string }> {
  const { data, error } = await db.rpc("shop_content_shift", { p_from: from, p_days: days });
  if (error) return error;
  return Number(data ?? 0);
}

export async function GET(req: Request) {
  const g = await adminGuard(req);
  if (g instanceof Response) return g;
  const { db } = g;
  const q = new URL(req.url).searchParams;
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  if (!isDay(from) || !isDay(to) || daysBetween(from, to) < 0 || daysBetween(from, to) > 62) {
    return badRequest("ช่วงวันที่ไม่ถูกต้อง");
  }
  const today = bkkDay();
  const [posts, ideas, soon] = await Promise.all([
    db.from("shop_content_posts").select(CONTENT_COLS).gte("post_date", from).lte("post_date", to)
      .order("post_date").order("created_at"),
    db.from("shop_content_posts").select(CONTENT_COLS).is("post_date", null).order("created_at"),
    db.from("shop_content_posts").select(CONTENT_COLS).gte("post_date", today).lte("post_date", bkkDay(1))
      .order("post_date").order("created_at"),
  ]);
  const error = posts.error ?? ideas.error ?? soon.error;
  if (error) return dbError("list", error);
  return json({ today, posts: posts.data, ideas: ideas.data, soon: soon.data });
}

export async function POST(req: Request) {
  const g = await adminGuard(req);
  if (g instanceof Response) return g;
  const { db } = g;
  const body = await readJson(req);
  if (!body) return badRequest("ข้อมูลไม่ถูกต้อง");

  if (body.action === "shift") {
    const days = body.days;
    if (!isDay(body.from) || typeof days !== "number" || !Number.isInteger(days) || !days || Math.abs(days) > 30) {
      return badRequest("เลื่อนได้ครั้งละ 1-30 วัน");
    }
    const n = await shift(db, body.from, days);
    if (typeof n !== "number") return dbError("shift", n);
    return json({ shifted: n });
  }

  const f = readContentFields(body, true);
  if (typeof f === "string") return badRequest(f);
  if (f.status === "posted") return badRequest("เพิ่มเป็นโพสต์ใหม่ก่อน แล้วค่อยกดลงแล้ว");
  let shifted = 0;
  if (body.shift === true && f.post_date) {
    const n = await shift(db, f.post_date, 1);
    if (typeof n !== "number") return dbError("shift", n);
    shifted = n;
  }
  const { data, error } = await db.from("shop_content_posts").insert(f).select(CONTENT_COLS).single();
  if (error) return dbError("create", error);
  return json({ post: data, shifted }, 201);
}

export async function PATCH(req: Request) {
  const g = await adminGuard(req);
  if (g instanceof Response) return g;
  const { db } = g;
  const body = await readJson(req);
  const id = typeof body?.id === "string" && UUID_RE.test(body.id) ? body.id : "";
  if (!body || !id) return badRequest("ข้อมูลไม่ถูกต้อง");
  const f = readContentFields(body, false);
  if (typeof f === "string") return badRequest(f);
  if (!Object.keys(f).length) return badRequest("ไม่มีอะไรให้แก้");

  const { data: old } = await db.from("shop_content_posts").select("id, image_url, status").eq("id", id).maybeSingle();
  if (!old) return json({ error: "ไม่พบโพสต์นี้" }, 404);

  let shifted = 0;
  if (body.shift === true && f.post_date) {
    const n = await shift(db, f.post_date, 1);
    if (typeof n !== "number") return dbError("shift", n);
    shifted = n;
  }
  const row: Record<string, unknown> = { ...f, updated_at: new Date().toISOString() };
  // กด "ลงแล้ว" = จำเวลาไว้ · เปลี่ยนกลับเป็นอย่างอื่น = ลบเวลาออก
  if (f.status && f.status !== old.status) row.posted_at = f.status === "posted" ? new Date().toISOString() : null;
  const { data, error } = await db.from("shop_content_posts").update(row).eq("id", id).select(CONTENT_COLS);
  if (error) return dbError("update", error);
  if (!data?.length) return json({ error: "ไม่พบโพสต์นี้" }, 404);
  if (f.image_url === "" && old.image_url) await removeUploaded(db, old.image_url as string);
  return json({ post: data[0], shifted });
}

export async function DELETE(req: Request) {
  const g = await adminGuard(req);
  if (g instanceof Response) return g;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return badRequest("ข้อมูลไม่ถูกต้อง");
  const { data, error } = await g.db.from("shop_content_posts").delete().eq("id", id).select("id, image_url");
  if (error) return dbError("delete", error);
  if (!data?.length) return json({ error: "ไม่พบโพสต์นี้" }, 404);
  await removeUploaded(g.db, data[0].image_url as string);
  return json({ deleted: id });
}
