import { readCookie } from "@/lib/shop/admin.server";
import { OPS_COOKIE, deleteOpsSession, opsCookie } from "@/lib/ops/ops.server";

/** POST /ops/signout — ลบ session แล้วกลับหน้า /ops/crowd (ฟอร์มธรรมดา ไม่ใช่ Server Action) */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await deleteOpsSession(readCookie(req, OPS_COOKIE));
  const headers = new Headers({ Location: "/ops/crowd", "Cache-Control": "no-store" });
  headers.append("Set-Cookie", opsCookie("", 0));
  return new Response(null, { status: 303, headers });
}
