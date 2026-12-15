/**
 * ปฏิทินคอนเทนต์ไลน์ (ตาราง shop_content_posts, 0038) — ใช้ทั้งหลังบ้าน (มือถือ) และ API
 * หนึ่งโพสต์ = รูป + แคปชั่นที่จะส่งบรอดแคสต์ในไลน์ร้าน · post_date null = อยู่ในคลังไอเดีย
 */

export const KINDS = {
  order: { label: "ชวนสั่ง", icon: "🛍️" },
  behind: { label: "เบื้องหลัง", icon: "🔪" },
  howto: { label: "วิธีกิน", icon: "🍚" },
  review: { label: "รีวิวลูกค้า", icon: "💬" },
  chat: { label: "ชวนคุย", icon: "🗳️" },
  trend: { label: "เทศกาล/เทรนด์", icon: "🎉" },
  news: { label: "ประกาศร้าน", icon: "📣" },
} as const;
export type Kind = keyof typeof KINDS;

export const STATUSES = {
  plan: "วางแผน",
  ready: "เตรียมภาพแล้ว",
  posted: "ลงแล้ว",
  skipped: "ไม่ลง",
} as const;
export type Status = keyof typeof STATUSES;

export type ContentPost = {
  id: string;
  /** "YYYY-MM-DD" · null = คลังไอเดีย */
  post_date: string | null;
  title: string;
  kind: Kind;
  status: Status;
  caption: string;
  image_url: string;
  /** ภาพ / สิ่งที่ต้องถ่าย */
  shot_note: string;
  /** หมายเหตุ (ในคลังไอเดีย = ใช้ตอนไหน) */
  note: string;
  posted_at: string | null;
  created_at: string;
};

export const CONTENT_COLS = "id, post_date, title, kind, status, caption, image_url, shot_note, note, posted_at, created_at";

export const LIMITS = { title: 120, caption: 5000, shot_note: 300, note: 500 } as const;

/** ช่องที่ยังต้องเติมในแคปชั่น เช่น [จำนวนวัน] หรือ __ */
export const BLANK_RE = /\[[^\]\n]{1,40}\]|_{2,}/g;
export const hasBlanks = (s: string) => new RegExp(BLANK_RE.source).test(s);

export type ContentFields = {
  post_date?: string | null;
  title?: string;
  kind?: Kind;
  status?: Status;
  caption?: string;
  shot_note?: string;
  note?: string;
  image_url?: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" ที่เป็นวันจริง */
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** ช่องที่แก้ได้เท่านั้น — ค่าผิด = ข้อความบอกว่าช่องไหน · create = ต้องมีหัวข้อ */
export function readContentFields(b: Record<string, unknown>, create: boolean): ContentFields | string {
  const f: ContentFields = {};
  if ("post_date" in b) {
    if (b.post_date !== null && !isDay(b.post_date)) return "วันที่ไม่ถูกต้อง";
    f.post_date = b.post_date as string | null;
  }
  if (create || "title" in b) {
    const t = typeof b.title === "string" ? b.title.trim() : "";
    if (!t || t.length > LIMITS.title) return `หัวข้อต้องมี 1-${LIMITS.title} ตัวอักษร`;
    f.title = t;
  }
  if ("kind" in b) {
    if (typeof b.kind !== "string" || !(b.kind in KINDS)) return "ประเภทไม่ถูกต้อง";
    f.kind = b.kind as Kind;
  }
  if ("status" in b) {
    if (typeof b.status !== "string" || !(b.status in STATUSES)) return "สถานะไม่ถูกต้อง";
    f.status = b.status as Status;
  }
  const texts = [
    ["caption", "แคปชั่น"],
    ["shot_note", "ภาพที่ต้องใช้"],
    ["note", "หมายเหตุ"],
  ] as const;
  for (const [k, name] of texts) {
    if (!(k in b)) continue;
    // แคปชั่นเก็บช่องว่างหน้าบรรทัดไว้ (จัดย่อหน้าเอง) ตัดแค่หัวท้าย
    const v = typeof b[k] === "string" ? (b[k] as string).replace(/\r\n?/g, "\n").trim() : null;
    if (v === null || v.length > LIMITS[k]) return `${name}ยาวได้ไม่เกิน ${LIMITS[k].toLocaleString("en-US")} ตัวอักษร`;
    f[k] = v;
  }
  // เอารูปออกได้ (ใส่รูปใหม่ผ่าน /content/image)
  if ("image_url" in b) {
    if (b.image_url !== "") return "เปลี่ยนรูปผ่านปุ่มอัปโหลดรูป";
    f.image_url = "";
  }
  return f;
}

/** วันที่ตามเวลาไทย บวก n วัน */
export function bkkDay(add = 0, now = Date.now()): string {
  return new Date(now + 7 * 3600_000 + add * 86400_000).toISOString().slice(0, 10);
}

/** บวกวันให้ "YYYY-MM-DD" */
export function plusDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
}

/** จำนวนวันจาก a ถึง b */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);
}

export const MONTH_NAMES = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];

/** "2026-12" → "ธันวาคม 2569" */
export function monthText(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y + 543}`;
}

/** "2026-12" บวก n เดือน */
export function plusMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** ช่องในปฏิทินของเดือนนั้น (เริ่มวันอาทิตย์ ครบสัปดาห์) — วันแรกถึงวันสุดท้ายของตาราง */
export function monthGrid(ym: string): string[] {
  const first = `${ym}-01`;
  const start = plusDays(first, -new Date(`${first}T00:00:00Z`).getUTCDay());
  const last = plusDays(`${plusMonths(ym, 1)}-01`, -1);
  const end = plusDays(last, 6 - new Date(`${last}T00:00:00Z`).getUTCDay());
  const days: string[] = [];
  for (let d = start; d <= end; d = plusDays(d, 1)) days.push(d);
  return days;
}

const DAY_FULL = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

/** "2026-12-15" → "อังคาร 15 ธันวาคม 2569" */
export function longDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${DAY_FULL[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTH_NAMES[m - 1]} ${y + 543}`;
}
