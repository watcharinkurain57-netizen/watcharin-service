/**
 * ชิ้นส่วนแบรนด์ของหน้าร้าน: ลายภาพวาดมือแนวภาพพิมพ์แกะไม้ และโลโก้ ฉ6 (คู่มือแบรนด์ shop/brand/)
 * ไฟล์อยู่ใน public/shop/brand — พื้นขาวของลายย้อมเป็นสีครีม #FBF8F0 แล้ว วางบนพื้นครีมได้เลย
 * โลโก้แยกเป็นชั้น (ตัวหนังสือ / แซลมอน / กุ้ง / ประกาย) ให้ตอนเปิดหน้าขยับเข้ามาทีละชิ้น ดู storefront.css
 */

const BAND = {
  top: { w: 1456, h: 445 },
  bottom: { w: 1456, h: 418 },
} as const;

/** แถบลายแนวนอน: top = ปลาแซลมอนทั้งตัว ชิ้นแซลมอน กุ้ง · bottom = กุ้ง ถ้วยกุ้งแช่น้ำปลา ลูกเต๋าแซลมอน
 *  จอคอมวางสองแถบต่อกันเป็นแถวยาว (.sf-bands) */
export function Band({ which, className = "" }: { which: "top" | "bottom"; className?: string }) {
  const { w, h } = BAND[which];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ลายประดับ ไฟล์ webp ขนาดพอดีแล้ว 2 ขนาด
    <img
      className={`sf-band is-${which} ${className}`.trim()}
      src={`/shop/brand/band-${which}-900.webp`}
      srcSet={`/shop/brand/band-${which}-900.webp 900w, /shop/brand/band-${which}.webp 1456w`}
      sizes="(min-width: 960px) 800px, 100vw"
      width={w}
      height={h}
      alt=""
      decoding="async"
      // แถบล่างในหัวหน้าโชว์เฉพาะจอคอม — lazy ทำให้มือถือไม่โหลดภาพที่ซ่อนอยู่
      loading={which === "bottom" ? "lazy" : undefined}
      fetchPriority={which === "top" ? "high" : "auto"}
    />
  );
}

/** ประกายสี่แฉกในโลโก้ — ตำแหน่ง/ขนาดเป็น % ของภาพโลโก้ (วัดจากไฟล์ โลโก้-ฉ6.png) */
const SPARKS = [
  { left: 13.72, top: 3.31, w: 7.02 },
  { left: 10.57, top: 20.61, w: 3.86 },
  { left: 84.86, top: 79.97, w: 3.55 },
  { left: 73.5, top: 89.48, w: 5.76 },
];

/** โลโก้ ฉ6 "แซลดอง กุ้งแช่" — ตกแต่งล้วน ชื่อร้านจริงอยู่ใน h1 ที่ครอบ */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`sf-logo ${className}`.trim()} aria-hidden="true">
      {/* eslint-disable @next/next/no-img-element -- ชั้นของโลโก้ซ้อนกันเป๊ะ ต้องเป็น img ธรรมดาขนาดเท่ากัน */}
      <img className="sf-logo-text" src="/shop/brand/logo-text.webp" width={1100} height={602} alt="" />
      <img className="sf-logo-salmon" src="/shop/brand/logo-salmon.webp" width={1100} height={602} alt="" />
      <img className="sf-logo-shrimp" src="/shop/brand/logo-shrimp.webp" width={1100} height={602} alt="" />
      {/* eslint-enable @next/next/no-img-element */}
      {SPARKS.map((s, i) => (
        <svg
          key={i}
          className="sf-spark"
          viewBox="0 0 100 100"
          style={{ left: `${s.left}%`, top: `${s.top}%`, width: `${s.w}%` }}
        >
          <path d="M50 0C54 34 66 46 100 50C66 54 54 66 50 100C46 66 34 54 0 50C34 46 46 34 50 0Z" />
        </svg>
      ))}
    </span>
  );
}
