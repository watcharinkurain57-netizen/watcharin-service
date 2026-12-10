import { createHash, randomBytes } from "node:crypto";
import { readCookie } from "@/lib/shop/admin.server";
import { OPS_DAYS, createOpsSession, opsCookie } from "@/lib/ops/ops.server";
import { SITE } from "@/lib/shop/richmenu";
import { shopDb, shopSupabaseEnv } from "@/lib/shop/shop.server";

/**
 * เข้า /ops ด้วยบัญชี Google — แบบเดียวกับ /api/shop/admin/google แต่ได้คุกกี้คนละตัว (ops_session, Path=/ops)
 * เข้าได้เฉพาะบัญชีใน app_admins · token ของ Supabase ถูกยกเลิกทันทีหลังเช็ก (ไม่ได้ล็อกอินส่วนอื่นของเว็บ)
 * ผลลัพธ์กลับไปที่ /ops/crowd?google=<ok|denied|cancelled|failed> (ไม่มีข้อมูลส่วนตัวใน URL)
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PKCE_COOKIE = "ops_pkce";
const PKCE_PATH = "/api/ops/google";
const VERIFIER_RE = /^[A-Za-z0-9_-]{43,128}$/;

const pkceCookie = (v: string, maxAge: number) =>
  `${PKCE_COOKIE}=${v}; Path=${PKCE_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

function base(req: Request): string {
  return process.env.VERCEL_ENV === "production" ? SITE : new URL(req.url).origin;
}

function back(req: Request, result: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: `${base(req)}/ops/crowd?google=${result}`, "Cache-Control": "no-store" });
  for (const c of [...cookies, pkceCookie("", 0)]) headers.append("Set-Cookie", c);
  return new Response(null, { status: 303, headers });
}

type TokenReply = { access_token?: string; user?: { id?: string } };

export async function GET(req: Request) {
  const env = shopSupabaseEnv();
  const db = shopDb();
  if (!env || !db) return back(req, "failed");
  const q = new URL(req.url).searchParams;

  if (q.get("error") || q.get("error_description")) return back(req, "cancelled");

  const code = q.get("code");
  if (!code) {
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const authorize = new URL(`${env.url}/auth/v1/authorize`);
    authorize.searchParams.set("provider", "google");
    authorize.searchParams.set("redirect_to", `${base(req)}${PKCE_PATH}`);
    authorize.searchParams.set("code_challenge", challenge);
    authorize.searchParams.set("code_challenge_method", "s256");
    authorize.searchParams.set("prompt", "select_account");
    const headers = new Headers({ Location: authorize.toString(), "Cache-Control": "no-store" });
    headers.append("Set-Cookie", pkceCookie(verifier, 600));
    return new Response(null, { status: 303, headers });
  }

  const verifier = readCookie(req, PKCE_COOKIE);
  if (!VERIFIER_RE.test(verifier) || code.length > 500) return back(req, "failed");

  let userId = "";
  let access = "";
  try {
    const res = await fetch(`${env.url}/auth/v1/token?grant_type=pkce`, {
      method: "POST",
      headers: { apikey: env.key, "Content-Type": "application/json" },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => null)) as TokenReply | null;
    if (!res.ok || !body?.access_token || !body.user?.id) {
      console.error("[ops] google exchange:", res.status);
      return back(req, "failed");
    }
    userId = body.user.id;
    access = body.access_token;
  } catch (e) {
    console.error("[ops] google exchange:", (e as Error).message);
    return back(req, "failed");
  }

  try {
    const res = await fetch(`${env.url}/auth/v1/logout?scope=local`, {
      method: "POST",
      headers: { apikey: env.key, Authorization: `Bearer ${access}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    await res.arrayBuffer().catch(() => {});
  } catch (e) {
    console.error("[ops] google logout:", (e as Error).message);
  }

  const { data: admin, error } = await db.from("app_admins").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) {
    console.error("[ops] google check:", error.message);
    return back(req, "failed");
  }
  if (!admin) return back(req, "denied");

  const session = await createOpsSession(userId);
  if (!session) return back(req, "failed");
  return back(req, "ok", [opsCookie(session, OPS_DAYS * 86400)]);
}
