import { Kanit } from "next/font/google";

/**
 * Kanit = ฟอนต์ของแบรนด์ (คู่มือแบรนด์: SemiBold หัวข้อ, Regular/Medium เนื้อความ)
 * ใช้เฉพาะหน้าร้านและหน้าข้อมูลร้าน หลังบ้านยังใช้ฟอนต์ของเว็บหลัก
 */
export const kanit = Kanit({
  variable: "--font-kanit",
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});
