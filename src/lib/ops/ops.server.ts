import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { shopDb } from "@/lib/shop/shop.server";

/**
 * หน้าส่วนตัวของเจ้าของเว็บ (/ops/*) — แยกจากหลังบ้านร้านและ workspace เดิม
 *
 * เข้าได้ทางเดียว: Google (/api/ops/google) แล้วต้องอยู่ใน app_admins
 * คุกกี้ ops_session ส่งเฉพาะ /ops · เก็บแค่ hash ใน public.ops_sessions (0037) · อายุ 7 วัน
 * ทุกครั้งที่เปิดหน้า เช็กทั้ง session และ app_admins ซ้ำ — เอาออกจาก app_admins = หมดสิทธิ์ทันที
 * ฐานข้อมูลใช้ตัวเดียวกับร้าน (secret key ฝั่ง server) ไม่ผูกกับ INTERNAL_WORKSPACE_ENABLED
 */

export const OPS_COOKIE = "ops_session";
export const OPS_DAYS = 7;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function opsCookie(token: string, maxAge: number): string {
  return `${OPS_COOKIE}=${token}; Path=/ops; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

/** เปิด session ใหม่ → รหัสสำหรับคุกกี้ · บันทึกไม่ได้ = null */
export async function createOpsSession(userId: string): Promise<string | null> {
  const db = shopDb();
  if (!db) return null;
  const token = randomBytes(32).toString("base64url");
  const { error } = await db.from("ops_sessions").insert({
    token_hash: sha256(token),
    user_id: userId,
    expires_at: new Date(Date.now() + OPS_DAYS * 86400_000).toISOString(),
  });
  if (error) {
    console.error("[ops] session insert:", error.message);
    return null;
  }
  // เก็บกวาด session หมดอายุ
  await db.from("ops_sessions").delete().lt("expires_at", new Date().toISOString());
  return token;
}

/** session ที่ใช้ได้ และผู้ใช้ยังเป็นแอดมินอยู่ */
export async function opsAuthorized(): Promise<boolean> {
  const db = shopDb();
  if (!db) return false;
  const token = (await cookies()).get(OPS_COOKIE)?.value ?? "";
  if (!TOKEN_RE.test(token)) return false;

  const { data: s, error } = await db
    .from("ops_sessions")
    .select("user_id")
    .eq("token_hash", sha256(token))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) console.error("[ops] session:", error.message);
  if (!s) return false;

  const { data: admin } = await db.from("app_admins").select("user_id").eq("user_id", s.user_id).maybeSingle();
  return !!admin;
}

/** ลบ session ของคุกกี้นี้ (ออกจากระบบ) */
export async function deleteOpsSession(token: string): Promise<void> {
  const db = shopDb();
  if (!db || !TOKEN_RE.test(token)) return;
  await db.from("ops_sessions").delete().eq("token_hash", sha256(token));
}
