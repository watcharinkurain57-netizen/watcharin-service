/** ข้อความวันและเวลาของสาขา ใช้ทั้งหน้าร้าน (ฝั่งมือถือ) และหน้าข้อมูลร้าน (ฝั่งเซิร์ฟเวอร์) */

const DAY_NAMES = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

/** [1,2,3,4,5] → "จันทร์-ศุกร์" · [6,0] → "เสาร์-อาทิตย์" (เริ่มนับจากวันจันทร์) */
export function daysText(days: number[]): string {
  const order = [...new Set(days)].map((d) => (d + 6) % 7).sort((a, b) => a - b);
  if (!order.length) return "ยังไม่ระบุวัน";
  if (order.length === 7) return "ทุกวัน";
  const name = (i: number) => DAY_NAMES[(i + 1) % 7];
  const inRow = order.every((d, i) => i === 0 || d === order[i - 1] + 1);
  if (inRow && order.length > 2) return `${name(order[0])}-${name(order[order.length - 1])}`;
  return order.map(name).join(inRow ? "-" : ", ");
}

/** ["11:00", …, "17:30"] → "11:00-17:30" */
export function slotsText(slots: string[]): string {
  if (!slots.length) return "";
  return slots.length === 1 ? slots[0] : `${slots[0]}-${slots[slots.length - 1]}`;
}
