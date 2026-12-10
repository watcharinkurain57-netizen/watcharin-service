import { adminGuard, json } from "@/lib/shop/admin.server";

/**
 * GET /api/shop/admin/crowd — สถานะระบบเก็บข้อมูล crowd (repo crowd-data)
 * อ่านผ่าน public.crowd_monitor() อย่างเดียว (0035/0036) · schema crowd ยังปิดอยู่
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await adminGuard(req);
  if (g instanceof Response) return g;
  const { data, error } = await g.db.rpc("crowd_monitor", { p_hours: 48 });
  if (error) {
    console.error("[crowd] monitor:", error.message);
    return json({ error: "อ่านข้อมูล crowd ไม่ได้" }, 502);
  }
  return json(data);
}
