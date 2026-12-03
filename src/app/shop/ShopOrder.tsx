"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { daysText, slotsText } from "@/lib/shop/format";
import { lineLogin } from "@/lib/shop/liff";
import { Band, Logo } from "./Brand";
import { kanit } from "./fonts";

type MenuItem = {
  name: string;
  description: string;
  price: number;
  points: number;
  redeemable: boolean;
  available: boolean;
  image_url: string;
};
type Config = {
  shopName: string;
  /** delivery = ส่งถึงที่ ลูกค้าใส่ที่อยู่ + เบอร์โทร · slots = เวลาส่ง */
  branch: { slug: string; name: string; pickupNote: string; openchatUrl: string; delivery: boolean };
  /** "19:30" ปิดรับออร์เดอร์ของวันถัดไป */
  cutoff: string;
  /** "08:00" เริ่มรับออร์เดอร์ทุกวัน · null = รับตลอด */
  openFrom: string | null;
  /** ยังไม่ถึงเวลาเริ่มรับ → เวลาที่เปิด (pickupLabel เป็น null) */
  opensAt: string | null;
  slots: string[];
  /** null = สาขานี้ปิดรับออร์เดอร์อยู่ */
  pickupLabel: string | null;
  menu: MenuItem[];
  customer: { code: string; nickname: string; points: number } | null;
  /** true = QR จาก Omise ระบบเช็กเงินเข้าเอง */
  gateway: boolean;
  /** ออร์เดอร์ที่จ่ายแล้วของรอบรับของนี้ */
  roundOrders: number;
  /** ธนาคารที่กดจ่ายผ่านแอปได้ (Omise mobile banking) ว่าง = มีแต่ QR */
  banks: string[];
  /** LIFF ของสาขา ไว้ดึงชื่อจากไลน์และจำลูกค้าด้วยบัญชีไลน์ — ว่าง = ลูกค้าพิมพ์ชื่อเอง มือถือจำไว้ */
  liffId: string;
};
/** เปิด /shop เฉย ๆ ตอนมีหลายสาขา — ให้เลือกสาขาก่อน (ปกติลูกค้าเข้าทางปุ่มในไลน์ของสาขาอยู่แล้ว) */
type Chooser = {
  shopName: string;
  /** days/slots/cutoff มีตั้งแต่หน้าร้านแบบใหม่ — เผื่อ API เก่ายังไม่ส่งมา */
  branches: {
    slug: string;
    name: string;
    pickupNote: string;
    delivery?: boolean;
    days?: number[];
    slots?: string[];
    cutoff?: string;
  }[];
};

const BANK_NAMES: Record<string, string> = {
  kbank: "กสิกรไทย",
  scb: "ไทยพาณิชย์",
  ktb: "กรุงไทย",
  bbl: "กรุงเทพ",
  bay: "กรุงศรี",
};

/** น้อยกว่านี้ไม่โชว์ — "สั่งแล้ว 1 ออร์เดอร์" ดูเงียบมากกว่าน่าเชื่อถือ */
const SHOW_ROUND_FROM = 3;
/** code/earned/points ไม่มี เมื่อธนาคารพากลับมาเปิดในเบราว์เซอร์ที่ไม่รู้จักลูกค้า */
type Placed = {
  orderNo: string;
  code?: string;
  pickupLabel: string;
  slot?: string;
  total: number;
  earned?: number;
  points?: number;
};
/** ออร์เดอร์ที่สร้างแล้ว รอเงินเข้า (โหมด Omise) — เก็บรายการไว้โชว์ เพราะตะกร้ายังไม่ล้างจนกว่าจะจ่าย */
type Bill = {
  orderId: string;
  token: string;
  total: number;
  lines: { name: string; qty: number; price: number }[];
  discount: number;
  freeName: string;
  /** วันรับของจริงของออร์เดอร์ (คิดตอนสั่ง) */
  pickupLabel: string;
};

const TOKEN_KEY = "shop-token";
const NICK_KEY = "shop-nick";
/** สาขาส่งถึงที่: จำที่อยู่ เบอร์ ตำแหน่ง ไว้ในเครื่อง ครั้งหน้าไม่ต้องพิมพ์ใหม่ */
const ADDR_KEY = "shop-addr";
const PHONE_KEY = "shop-phone";
const PIN_KEY = "shop-pin";

/** เบอร์ที่พิมพ์มา → ตัวเลขล้วน 0xxxxxxxxx (+66 → 0) · ไม่ใช่เบอร์ไทย = "" */
function cleanPhone(v: string): string {
  let d = v.replace(/[^0-9]/g, "");
  if (/^66[0-9]{8,9}$/.test(d)) d = `0${d.slice(2)}`;
  return /^0[0-9]{8,9}$/.test(d) ? d : "";
}

/** localStorage อาจโยน error ได้ (โหมดไม่ระบุตัวตน, LINE in-app browser บางรุ่น) */
function load(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* จำไม่ได้ก็แค่ต้องกรอกชื่อใหม่ครั้งหน้า */
  }
}
const baht = (n: number) => `${n.toLocaleString("th-TH")} บ.`;

/** ราก main ของหน้าร้าน — ฟอนต์ Kanit ของแบรนด์ + สไตล์ใน storefront.css */
const ROOT = `sf ${kanit.variable}`;

/** ผู้ใช้ตั้งเครื่องให้ลดการเคลื่อนไหว — ไม่ขยับอะไรที่ไม่จำเป็น */
function calm(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** ตัวเลขยอดรวมวิ่งไปหาค่าใหม่ (~0.3 วิ) ให้เห็นว่ายอดเปลี่ยน */
function useTween(target: number, ms = 320): number {
  const [shown, setShown] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = from === target || calm() ? 1 : Math.min(1, (t - t0) / ms);
      const v = Math.round(from + (target - from) * (1 - (1 - p) ** 3));
      current.current = v;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

/**
 * กด "เพิ่ม" แล้วรูปเมนูวงกลมเล็ก ๆ ลอยโค้งไปลงตะกร้า — บอกว่าของไปอยู่ไหน
 * แถบล่างอาจกำลังเลื่อนขึ้น (ตะกร้าเพิ่งมีของชิ้นแรก) จึงเล็งตำแหน่งปลายทางที่แถบจะไปหยุด
 */
function flyToBasket(from: HTMLElement, img: string, basket: HTMLElement | null) {
  if (!basket || calm() || typeof from.animate !== "function") return;
  const a = from.getBoundingClientRect();
  const b = basket.getBoundingClientRect();
  let shift = 0;
  const bar = basket.closest<HTMLElement>(".sf-bar");
  if (bar) {
    const t = getComputedStyle(bar).transform;
    if (t && t !== "none") shift = new DOMMatrixReadOnly(t).m42;
  }
  const size = 46;
  const sx = a.left + a.width / 2 - size / 2;
  const sy = a.top + a.height / 2 - size / 2;
  const dx = b.left + b.width / 2 - size / 2 - sx;
  const dy = b.top - shift + b.height / 2 - size / 2 - sy;
  const outer = document.createElement("div");
  outer.className = "sf-fly";
  outer.style.left = `${sx}px`;
  outer.style.top = `${sy}px`;
  const dot = document.createElement("div");
  dot.className = "sf-fly-dot";
  if (img) dot.style.backgroundImage = `url("${img}")`;
  outer.appendChild(dot);
  document.body.appendChild(outer);
  const ms = 640;
  const lift = Math.min(150, Math.abs(dy) * 0.3 + 60);
  outer.animate([{ transform: "translateX(0)" }, { transform: `translateX(${dx}px)` }], {
    duration: ms,
    easing: "cubic-bezier(.45,0,.55,1)",
    fill: "forwards",
  });
  const fall = dot.animate(
    [
      { transform: "translateY(0) scale(1)", easing: "cubic-bezier(.2,.7,.4,1)" },
      { transform: `translateY(${-lift}px) scale(1.06)`, offset: 0.32, easing: "cubic-bezier(.6,0,.9,.5)" },
      { transform: `translateY(${dy}px) scale(.38)`, opacity: 0.85 },
    ],
    { duration: ms, fill: "forwards" },
  );
  fall.onfinish = () => {
    outer.remove();
    basket.animate([{ transform: "scale(1)" }, { transform: "scale(1.3) rotate(-8deg)" }, { transform: "scale(1)" }], {
      duration: 420,
      easing: "cubic-bezier(.3,1.5,.5,1)",
    });
  };
}

/** เปิดจากปุ่มในไลน์: ชื่อในไลน์ + บัตรลูกค้าของบัญชีไลน์นี้ (/api/shop/line) */
type LineCard = {
  /** access token ของไลน์ ส่งไปกับออร์เดอร์ ("" = เซิร์ฟเวอร์เช็กไม่ผ่าน ใช้แบบเดิม) */
  token: string;
  name: string;
  customer: Config["customer"];
  /** รหัสบัตรให้มือถือจำ (null = ไลน์นี้ยังไม่เคยสั่ง) */
  cardToken: string | null;
};
async function lineCard(liffId: string, phoneToken: string): Promise<LineCard | null> {
  const line = await lineLogin(liffId);
  if (!line) return null;
  const out: LineCard = { token: "", name: line.name, customer: null, cardToken: null };
  if (!line.token) return out;
  try {
    const res = await fetch("/api/shop/line", {
      method: "POST",
      headers: { "x-line-token": line.token, ...(phoneToken ? { "x-shop-token": phoneToken } : {}) },
      cache: "no-store",
    });
    const body = await res.json();
    if (res.ok && body.line) {
      out.token = line.token;
      out.customer = body.customer ?? null;
      out.cardToken = body.token ?? null;
    }
  } catch {
    /* เน็ตสะดุด — ใช้แค่ชื่อ มือถือจำบัตรแบบเดิม */
  }
  return out;
}

/**
 * QR ของ Omise เป็น SVG — มือถือหลายรุ่นกดค้างบันทึก SVG ไม่ได้ จึงวาดลง canvas เป็น PNG
 * route อยู่โดเมนเดียวกัน canvas ไม่ติด taint
 */
async function qrToPng(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("qr");
  const blob = await res.blob();
  const src = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const w = 720;
    const h = Math.round(w * ((img.naturalHeight || 1) / (img.naturalWidth || 1)));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** branch = slug จาก /shop/<slug> · ไม่ส่ง = /shop (สาขาเดียวใช้สาขานั้น หลายสาขาให้เลือก) */
export function ShopOrder({ branch }: { branch?: string }) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [choose, setChoose] = useState<Chooser | null>(null);
  const [loadError, setLoadError] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [nick, setNick] = useState("");
  /** มีชื่อแล้ว (จำไว้ / จากไลน์) โชว์เป็นบรรทัดเดียว กด "แก้" ถึงจะเป็นช่องพิมพ์ */
  const [editNick, setEditNick] = useState(true);
  const [slot, setSlot] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  /** "lat,lng" จากปุ่มใช้ตำแหน่งตอนนี้ (ไม่บังคับ) */
  const [pin, setPin] = useState("");
  const [locating, setLocating] = useState(false);
  const [useReward, setUseReward] = useState(false);
  const [step, setStep] = useState<"menu" | "pay" | "done">("menu");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [bill, setBill] = useState<Bill | null>(null);
  const [qr, setQr] = useState("");
  const [expired, setExpired] = useState(false);
  /** กลับมาจากแอปธนาคาร (/shop/<สาขา>?paid=<order id>) — รอเช็กว่าจ่ายสำเร็จไหม */
  const [back, setBack] = useState<{ orderId: string; failed: boolean } | null>(null);
  const checking = useRef(false);
  /** access token ของไลน์ (เปิดจากปุ่มในไลน์) — ส่งไปกับออร์เดอร์ ให้ใช้บัตรของบัญชีไลน์นี้ */
  const lineToken = useRef("");

  useEffect(() => {
    const token = load(TOKEN_KEY);
    const query = branch ? `?branch=${encodeURIComponent(branch)}` : "";
    fetch(`/api/shop/config${query}`, { headers: token ? { "x-shop-token": token } : {} })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "โหลดเมนูไม่สำเร็จ");
        if (body.branches) {
          setChoose(body);
          return;
        }
        setCfg(body);
        setSlot(body.slots[0] ?? "");
        if (body.branch?.delivery) {
          setAddress(load(ADDR_KEY));
          setPhone(load(PHONE_KEY));
          setPin(load(PIN_KEY));
        }
        const paidId = new URLSearchParams(window.location.search).get("paid");
        if (paidId) setBack({ orderId: paidId, failed: false });
        const known = load(NICK_KEY) || body.customer?.nickname || "";
        setNick(known);
        if (known) setEditNick(false);
        // เปิดจากปุ่มในไลน์: ใช้บัตรของบัญชีไลน์ (เปลี่ยนมือถือก็ได้แต้มเดิม) และชื่อในไลน์ถ้ายังไม่มีชื่อ
        lineCard(body.liffId, token).then((line) => {
          if (!line) return;
          lineToken.current = line.token;
          const card = line.customer;
          if (card && line.cardToken) {
            setCfg((c) => (c ? { ...c, customer: card } : c));
            if (line.cardToken !== token) {
              // บัตรของไลน์นี้ไม่ใช่บัตรที่มือถือจำไว้ (มือถือใหม่) — จำบัตรนี้แทน
              save(TOKEN_KEY, line.cardToken);
              save(NICK_KEY, card.nickname);
              setNick(card.nickname);
              setEditNick(false);
              return;
            }
          }
          const name = card?.nickname || line.name;
          if (!name) return;
          // ยังไม่มีชื่อ (และยังไม่ได้เริ่มพิมพ์เอง) — ใช้ชื่อจากไลน์
          setNick((cur) => {
            if (cur) return cur;
            setEditNick(false);
            return name;
          });
        });
      })
      .catch((e: Error) => setLoadError(e.message || "โหลดเมนูไม่สำเร็จ ลองรีเฟรช"));
  }, [branch]);

  const points = cfg?.customer?.points ?? 0;

  const sum = useMemo(() => {
    if (!cfg) return { lines: [], sub: 0, discount: 0, freeName: "", total: 0, count: 0 };
    const lines = cfg.menu
      .filter((m) => cart[m.name])
      .map((m) => ({ ...m, qty: cart[m.name] }));
    const sub = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const count = lines.reduce((s, l) => s + l.qty, 0);
    // แลกฟรีกล่องที่แพงที่สุดที่แลกได้ — ตรงกับ shop_place_order()
    const best = useReward && points >= 10
      ? lines.filter((l) => l.redeemable).sort((a, b) => b.price - a.price)[0]
      : undefined;
    const discount = best?.price ?? 0;
    return { lines, sub, discount, freeName: best?.name ?? "", total: sub - discount, count };
  }, [cfg, cart, useReward, points]);

  const change = (name: string, delta: number) =>
    setCart((c) => ({ ...c, [name]: Math.min(20, Math.max(0, (c[name] ?? 0) + delta)) }));

  /** ตะกร้าในแถบล่าง (มือถือ) / กล่องออร์เดอร์ด้านขวา (จอใหญ่) — ปลายทางของรูปที่ลอยไป */
  const basketRef = useRef<HTMLSpanElement>(null);
  /** ปุ่ม "เพิ่ม" กลายเป็นปุ่ม − จำนวน + — ย้าย focus ตามให้คนใช้คีย์บอร์ดไม่หลุด */
  const addBtn = useRef<Record<string, HTMLButtonElement | null>>({});
  const plusBtn = useRef<Record<string, HTMLButtonElement | null>>({});
  const shownTotal = useTween(sum.total);

  function add(m: MenuItem, from: HTMLElement) {
    if ((cart[m.name] ?? 0) >= 20) return;
    const focused = document.activeElement === from;
    change(m.name, 1);
    flyToBasket(from, m.image_url, basketRef.current);
    if (focused && !cart[m.name]) requestAnimationFrame(() => plusBtn.current[m.name]?.focus());
  }

  function remove(m: MenuItem, from: HTMLElement) {
    const focused = document.activeElement === from;
    change(m.name, -1);
    if (focused && cart[m.name] === 1) requestAnimationFrame(() => addBtn.current[m.name]?.focus());
  }

  function goPay() {
    if (!cfg?.pickupLabel) {
      setError(cfg?.opensAt ? `ยังไม่เปิดรับออร์เดอร์ เปิดรับ ${cfg.opensAt}` : "สาขานี้ปิดรับออร์เดอร์อยู่");
      return;
    }
    if (!nick.trim()) {
      setError("กรอกชื่อเล่นก่อนนะคะ");
      setEditNick(true);
      document.getElementById("shop-nick")?.focus();
      return;
    }
    if (cfg.branch.delivery) {
      if (address.trim().length < 5) {
        setError("กรอกที่อยู่สำหรับส่งของก่อนนะคะ");
        document.getElementById("shop-addr")?.focus();
        return;
      }
      const p = cleanPhone(phone);
      if (!p) {
        setError("เบอร์โทรไม่ถูกต้อง ใส่เบอร์มือถือ 10 หลัก");
        document.getElementById("shop-phone")?.focus();
        return;
      }
      save(ADDR_KEY, address.trim());
      save(PHONE_KEY, p);
      save(PIN_KEY, pin);
    }
    setError("");
    save(NICK_KEY, nick.trim());
    if (cfg?.gateway) {
      void placeOrder();
      return;
    }
    setStep("pay");
    window.scrollTo(0, 0);
  }

  function finish(result: Placed) {
    setPlaced(result);
    const { code, points } = result;
    if (code && points !== undefined) {
      setCfg((c) => (c ? { ...c, customer: { code, nickname: nick.trim(), points } } : c));
    }
    setBack(null);
    if (window.location.search.includes("paid=")) window.history.replaceState(null, "", window.location.pathname);
    setCart({});
    setUseReward(false);
    setBill(null);
    setQr("");
    setStep("done");
    window.scrollTo(0, 0);
  }

  /** ส่งออร์เดอร์ — โหมดเดิม: หลังกด "โอนแล้ว" · โหมด Omise: ตอนกด "ไปจ่ายเงิน" เพื่อเอา QR */
  async function placeOrder() {
    setSending(true);
    setError("");
    const token = load(TOKEN_KEY);
    try {
      const res = await fetch("/api/shop/order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "x-shop-token": token } : {}),
          ...(lineToken.current ? { "x-line-token": lineToken.current } : {}),
        },
        body: JSON.stringify({
          branch: cfg?.branch.slug,
          nickname: nick.trim(),
          slot,
          items: sum.lines.map((l) => ({ name: l.name, qty: l.qty })),
          useReward: sum.discount > 0,
          ...(cfg?.branch.delivery ? { delivery: { address: address.trim(), phone: cleanPhone(phone), map: pin } } : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      save(TOKEN_KEY, body.token);
      if (body.payment === "omise" && body.paymentStatus !== "paid") {
        setBill({
          orderId: body.orderId,
          token: body.token,
          total: body.total,
          lines: sum.lines.map((l) => ({ name: l.name, qty: l.qty, price: l.price })),
          discount: sum.discount,
          freeName: sum.freeName,
          pickupLabel: body.pickupLabel,
        });
        setQr("");
        setExpired(false);
        setStep("pay");
        window.scrollTo(0, 0);
      } else {
        finish(body);
      }
    } catch (e) {
      setError((e as Error).message || "ส่งออร์เดอร์ไม่สำเร็จ ลองอีกครั้ง หรือทักแอดมินในไลน์");
    } finally {
      setSending(false);
    }
  }

  /** ปักหมุดจากตำแหน่งมือถือ — ไลน์/เบราว์เซอร์ถามขออนุญาตก่อน ไม่ให้ก็ใช้ที่อยู่ที่พิมพ์อย่างเดียว */
  function locate() {
    if (!navigator.geolocation) {
      setError("มือถือนี้ใช้ตำแหน่งไม่ได้ พิมพ์ที่อยู่อย่างเดียวก็พอค่ะ");
      return;
    }
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPin(`${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}`);
        setLocating(false);
      },
      () => {
        setError("เปิดตำแหน่งไม่ได้ (ไม่ได้อนุญาต หรือสัญญาณไม่พอ) พิมพ์ที่อยู่อย่างเดียวก็พอค่ะ");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }

  // QR ของออร์เดอร์ → PNG ให้กดค้างบันทึกได้ (แปลงไม่ได้ก็ใช้ SVG ตรง ๆ)
  useEffect(() => {
    if (!bill) return;
    const url = `/api/shop/pay?order=${bill.orderId}&t=${bill.token}`;
    let alive = true;
    qrToPng(url)
      .then((png) => alive && setQr(png))
      .catch(() => alive && setQr(url));
    return () => {
      alive = false;
    };
  }, [bill]);

  // รอเงินเข้า: ถามทุก 3 วิ และทันทีที่ลูกค้าสลับกลับมาจากแอปธนาคาร
  const check = useCallback(async () => {
    if (!bill || checking.current) return;
    checking.current = true;
    try {
      const res = await fetch(`/api/shop/pay/status?order=${bill.orderId}`, {
        headers: { "x-shop-token": bill.token },
        cache: "no-store",
      });
      const body = await res.json();
      if (body.status === "paid") finish(body);
      else if (body.status === "expired") setExpired(true);
    } catch {
      /* เน็ตสะดุด รอบหน้าค่อยถามใหม่ */
    } finally {
      checking.current = false;
    }
    // finish ใช้ state ล่าสุดผ่าน setter ทั้งหมด ไม่ต้องใส่ใน deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bill]);

  /** เปลี่ยนจาก QR ไปจ่ายในแอปธนาคาร — Omise พาเข้าแอปแล้วธนาคารส่งกลับมา /shop?paid=… */
  async function payByBank(bank: string) {
    if (!bill) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/shop/pay/bank", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-shop-token": bill.token },
        body: JSON.stringify({ order: bill.orderId, bank }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      window.location.href = body.url;
    } catch (e) {
      setError((e as Error).message || "เปิดแอปธนาคารไม่สำเร็จ ลองสแกน QR แทน");
      setSending(false);
    }
  }

  // กลับมาจากแอปธนาคาร: ถามสถานะจนรู้ผล (token อาจไม่มี ถ้าเปิดในเบราว์เซอร์อื่น)
  useEffect(() => {
    if (!back || back.failed) return;
    let alive = true;
    const token = load(TOKEN_KEY);
    const ask = async () => {
      try {
        const res = await fetch(`/api/shop/pay/status?order=${back.orderId}`, {
          headers: token ? { "x-shop-token": token } : {},
          cache: "no-store",
        });
        const body = await res.json();
        if (!alive) return;
        if (body.status === "paid") finish(body);
        else if (body.status === "expired" || res.status === 404) setBack({ ...back, failed: true });
      } catch {
        /* เน็ตสะดุด รอบหน้าค่อยถามใหม่ */
      }
    };
    void ask();
    const timer = setInterval(ask, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back]);

  useEffect(() => {
    if (step !== "pay" || !bill || expired) return;
    const timer = setInterval(check, 3000);
    const onShow = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [step, bill, expired, check]);


  /**
   * หัวหน้า: ลายภาพวาด + โลโก้ — โครงเดียวกันทุกสถานะ (โหลด / เลือกสาขา / เมนู / จ่ายเงิน)
   * React จึงไม่สร้างใหม่ ฉากเปิดหน้าเล่นครั้งเดียวตอนเข้าเว็บ ไม่เล่นซ้ำตอนเมนูโหลดเสร็จ
   */
  const hero = (children: ReactNode, { compact = false, solo = true } = {}) => (
    <header className={`sf-hero${compact ? " is-compact" : ""}`}>
      <div className="sf-bands">
        <Band which="top" />
        <Band which="bottom" />
      </div>
      <div className={`sf-hero-in${solo ? " is-solo" : ""}`}>
        <h1 className="sf-title">
          <span className="sf-sr">{cfg?.shopName || choose?.shopName || "แซลดอง กุ้งแช่"}</span>
          <Logo />
        </h1>
        {children}
      </div>
    </header>
  );

  if (choose) {
    const cutoffs = [...new Set(choose.branches.map((b) => b.cutoff).filter(Boolean))];
    return (
      <main id="main-content" className={ROOT}>
        {hero(<p className="sf-lede">แซลมอนดอง กุ้งดอง กุ้งแช่น้ำปลา และซาชิมิ ทำเอง สั่งล่วงหน้า</p>)}
        <section className="sf-choose" aria-labelledby="sf-choose-h">
          <h2 id="sf-choose-h" className="sf-h2">เลือกสาขาที่จะรับของ</h2>
          <nav className="sf-branches" aria-label="สาขา">
            {choose.branches.map((b) => (
              <a key={b.slug} className="sf-branch" href={`/shop/${b.slug}`}>
                <span className={`sf-mode${b.delivery ? " is-delivery" : ""}`}>{b.delivery ? "ส่งถึงที่" : "รับเอง"}</span>
                <b className="sf-branch-name">สาขา{b.name}</b>
                {b.days && b.days.length > 0 && (
                  <span className="sf-branch-when">
                    {daysText(b.days)}
                    {b.slots && b.slots.length > 0 && <> · {slotsText(b.slots)} น.</>}
                  </span>
                )}
                {!b.delivery && b.pickupNote && <span className="sf-branch-note">{b.pickupNote}</span>}
                {cutoffs.length > 1 && b.cutoff && <span className="sf-branch-note">สั่งก่อน {b.cutoff} น. ของวันก่อนรับ</span>}
                <svg className="sf-chev" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </a>
            ))}
          </nav>
          {cutoffs.length === 1 && <p className="sf-pill-note">สั่งและโอนก่อน {cutoffs[0]} น. ของวันก่อนรับของ</p>}
        </section>
        <Band which="bottom" className="sf-band-foot" />
        <footer className="sf-legal">
          <Link href="/shop/info">ข้อมูลร้าน ช่องทางติดต่อ และนโยบายคืนเงิน</Link>
        </footer>
      </main>
    );
  }

  if (!cfg) {
    return (
      <main id="main-content" className={ROOT}>
        {hero(
          <p className={`sf-loading${loadError ? " is-error" : ""}`} role="status">
            {loadError || "กำลังโหลดเมนู…"}
          </p>,
          // หน้าสาขาจัดโลโก้ไว้ซ้ายตั้งแต่ตอนโหลด ใบแจ้งรอบมาต่อทางขวา โลโก้ไม่กระโดด
          { solo: !branch },
        )}
      </main>
    );
  }

  /** สาขาส่งถึงที่เขียนว่า "ส่ง…" แทน "รับ…" */
  const verb = cfg.branch.delivery ? "ส่ง" : "รับ";
  const onMenu = !back && step === "menu";
  const stamps = Math.min(points, 10);

  const slip = (
    <div className="sf-slip">
      <div className="sf-slip-top">
        <span className="sf-slip-branch">สาขา{cfg.branch.name}</span>
        <span className={`sf-mode is-on-teal${cfg.branch.delivery ? " is-delivery" : ""}`}>
          {cfg.branch.delivery ? "ส่งถึงที่" : cfg.branch.pickupNote ? `รับที่ ${cfg.branch.pickupNote}` : "รับเอง"}
        </span>
      </div>
      {cfg.pickupLabel ? (
        <>
          <p className="sf-when">
            <small>{cfg.branch.delivery ? "สั่งตอนนี้ ส่งให้" : "สั่งตอนนี้ ได้รับ"}</small>
            <span>{cfg.pickupLabel}</span>
          </p>
          {/* สาขาเปิดแค่บางวัน (เช่น เสาร์-อาทิตย์) "วันทำการถัดไป" ไม่ตรง — วันรับจริงอยู่บรรทัดบน */}
          <p className="sf-cut">
            สั่งและโอนก่อน {cfg.cutoff} น. ของวันก่อน{cfg.branch.delivery ? "ส่ง" : "รับของ"}
            {cfg.openFrom && <> · เปิดรับ {cfg.openFrom}-{cfg.cutoff}</>}
          </p>
        </>
      ) : (
        <p className="sf-when is-closed">
          <span>{cfg.opensAt ? `ยังไม่เปิดรับ เปิดรับออร์เดอร์ ${cfg.opensAt}-${cfg.cutoff}` : "ตอนนี้สาขานี้ปิดรับออร์เดอร์"}</span>
        </p>
      )}
      {(cfg.pickupLabel && cfg.roundOrders >= SHOW_ROUND_FROM) || cfg.branch.openchatUrl ? (
        <div className="sf-slip-foot">
          {cfg.pickupLabel && cfg.roundOrders >= SHOW_ROUND_FROM && (
            <span className="sf-social">รอบนี้สั่งแล้ว {cfg.roundOrders} ออร์เดอร์</span>
          )}
          {cfg.branch.openchatUrl && (
            <a href={cfg.branch.openchatUrl} target="_blank" rel="noopener noreferrer">
              เข้ากลุ่มลูกค้าของสาขา (OpenChat)
            </a>
          )}
        </div>
      ) : null}
    </div>
  );

  return (
    <main id="main-content" className={ROOT}>
      {hero(onMenu ? slip : null, { compact: !onMenu, solo: !onMenu })}

      {back && step !== "done" && (
        <section className="sf-sheet" aria-live="polite">
          {back.failed ? (
            <>
              <h2 className="sf-sheet-h">ยังไม่ได้รับเงิน</h2>
              <p className="sf-err">การจ่ายในแอปธนาคารไม่สำเร็จหรือถูกยกเลิก ออร์เดอร์นี้ยังไม่ถูกส่งให้ร้าน</p>
              <button
                type="button"
                className="sf-btn"
                onClick={() => {
                  setBack(null);
                  window.history.replaceState(null, "", window.location.pathname);
                }}
              >
                กลับไปสั่งใหม่
              </button>
            </>
          ) : (
            <>
              <h2 className="sf-sheet-h">กำลังเช็กการจ่ายเงิน</h2>
              <p className="sf-wait" role="status"><span className="sf-dot" aria-hidden="true" />รอธนาคารยืนยัน… หน้านี้เปลี่ยนเอง</p>
            </>
          )}
        </section>
      )}

      {onMenu && (
        <div className="sf-body">
          <section className="sf-menu-col" aria-labelledby="sf-menu-h">
            <h2 id="sf-menu-h" className="sf-h2">เลือกเมนู</h2>
            <div className="sf-menu">
              {cfg.menu.map((m) => {
                const qty = cart[m.name] ?? 0;
                return (
                  <article
                    key={m.name}
                    className={`sf-card${m.available ? "" : " is-off"}${qty ? " is-picked" : ""}`}
                  >
                    <div className="sf-photo">
                      {m.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- รูปจาก Supabase Storage ที่เจ้าของร้านอัปโหลดเอง
                        <img src={m.image_url} alt={m.name} loading="lazy" decoding="async" />
                      ) : (
                        <span className="sf-initial" aria-hidden="true">{m.name.slice(0, 1)}</span>
                      )}
                      {m.points > 1 && <span className="sf-tag">{m.points} แต้ม</span>}
                      {qty > 0 && (
                        <span key={qty} className="sf-badge" aria-hidden="true">{qty}</span>
                      )}
                    </div>
                    <div className="sf-info">
                      <h3 className="sf-name">{m.name}</h3>
                      {m.description && <p className="sf-desc">{m.description}</p>}
                      <span className="sf-price">{baht(m.price)}</span>
                    </div>
                    {!m.available ? (
                      <span className="sf-soldout">วันนี้ไม่มี</span>
                    ) : (
                      <div className={`sf-qty${qty ? " is-on" : ""}`}>
                        <button
                          type="button"
                          className="sf-step"
                          aria-label={`ลด ${m.name}`}
                          disabled={!qty}
                          onClick={(e) => remove(m, e.currentTarget)}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
                        </button>
                        {qty ? (
                          <span className="sf-n" aria-live="polite">
                            <span key={qty}>{qty}</span>
                            <small> กล่อง</small>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="sf-add"
                            ref={(el) => {
                              addBtn.current[m.name] = el;
                            }}
                            aria-label={`เพิ่ม ${m.name}`}
                            onClick={(e) => add(m, e.currentTarget)}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                            เพิ่ม
                          </button>
                        )}
                        <button
                          type="button"
                          className="sf-step"
                          ref={(el) => {
                            plusBtn.current[m.name] = el;
                          }}
                          aria-label={`เพิ่ม ${m.name}`}
                          disabled={!qty}
                          onClick={(e) => add(m, e.currentTarget)}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <aside className="sf-order" aria-labelledby="sf-order-h">
            <div className="sf-panel">
              <h2 id="sf-order-h" className="sf-h2">ออร์เดอร์ของคุณ</h2>
              <div className="sf-cart">
                {sum.lines.length ? (
                  <ul className="sf-lines">
                    {sum.lines.map((l) => (
                      <li key={l.name}><span>{l.name} × {l.qty}</span><span>{baht(l.price * l.qty)}</span></li>
                    ))}
                    {sum.discount > 0 && (
                      <li className="is-free"><span>แลกแต้ม ฟรี {sum.freeName}</span><span>−{baht(sum.discount)}</span></li>
                    )}
                  </ul>
                ) : (
                  <p className="sf-cart-empty">ยังไม่ได้เลือกเมนู กด &ldquo;เพิ่ม&rdquo; ที่เมนูที่อยากได้</p>
                )}
              </div>
              {nick.trim() && !editNick ? (
                <div className="sf-row">
                  <span>สั่งในชื่อ <b>{nick}</b></span>
                  <button type="button" className="sf-link" onClick={() => setEditNick(true)}>แก้</button>
                </div>
              ) : (
                <div className="sf-field">
                  <label htmlFor="shop-nick">ชื่อเล่น (ใช้ชื่อในไลน์หรือชื่อเล่นก็ได้)</label>
                  <input id="shop-nick" value={nick} maxLength={30} autoComplete="nickname" placeholder="เช่น ต้น" onChange={(e) => setNick(e.target.value)} />
                </div>
              )}
              {cfg.branch.delivery && (
                <>
                  <div className="sf-field">
                    <label htmlFor="shop-addr">ที่อยู่สำหรับส่ง</label>
                    <textarea
                      id="shop-addr"
                      value={address}
                      rows={3}
                      maxLength={300}
                      autoComplete="street-address"
                      placeholder="บ้านเลขที่ ซอย ถนน หมู่บ้าน/คอนโด และจุดสังเกต"
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </div>
                  <div className="sf-field">
                    <label htmlFor="shop-phone">เบอร์โทร (ไว้โทรตอนไปส่ง)</label>
                    <input
                      id="shop-phone"
                      type="tel"
                      inputMode="tel"
                      value={phone}
                      maxLength={15}
                      autoComplete="tel"
                      placeholder="08x-xxx-xxxx"
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                  {pin ? (
                    <div className="sf-row">
                      <span>
                        ปักหมุดแล้ว ·{" "}
                        <a href={`https://www.google.com/maps?q=${pin}`} target="_blank" rel="noopener noreferrer">ดูแผนที่</a>
                      </span>
                      <button type="button" className="sf-link" onClick={() => setPin("")}>เอาออก</button>
                    </div>
                  ) : (
                    <button type="button" className="sf-link sf-locate" disabled={locating} onClick={locate}>
                      {locating ? "กำลังหาตำแหน่ง…" : "ใช้ตำแหน่งตอนนี้ปักหมุด (ไม่บังคับ)"}
                    </button>
                  )}
                </>
              )}
              <div className="sf-field">
                <label htmlFor="shop-slot">{cfg.branch.delivery ? "เวลาส่ง" : "เวลารับ"}</label>
                <select id="shop-slot" value={slot} onChange={(e) => setSlot(e.target.value)}>
                  {cfg.slots.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              {cfg.customer && (
                <div className="sf-card-points">
                  <div className="sf-points-head">
                    <span>บัตรสะสมแต้ม · รหัส {cfg.customer.code}</span>
                    <b>{points} แต้ม</b>
                  </div>
                  <div className="sf-stamps" role="img" aria-label={`สะสมแล้ว ${stamps} จาก 10 แต้ม`}>
                    {Array.from({ length: 10 }, (_, k) => (
                      <i key={k} className={k < stamps ? "is-on" : ""}>{k === 9 && k >= stamps ? "ฟรี" : ""}</i>
                    ))}
                  </div>
                  {points >= 10 ? (
                    <label className="sf-check">
                      <input type="checkbox" checked={useReward} onChange={(e) => setUseReward(e.target.checked)} />
                      ใช้ 10 แต้ม แลกฟรี 1 กล่อง (ยกเว้นเซ็ตรวม)
                    </label>
                  ) : (
                    <p className="sf-points-rule">ครบ 10 แต้ม แลกฟรี 1 กล่อง</p>
                  )}
                </div>
              )}
              {error && <p className="sf-err" role="alert">{error}</p>}
            </div>

            <div className={`sf-bar${sum.count ? " is-on" : ""}`}>
              <div className="sf-bar-in">
                <span className="sf-basket" ref={basketRef} aria-hidden="true">
                  <svg viewBox="0 0 24 24"><path d="M4 9h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8L4 9Zm4 0 4-5 4 5" /></svg>
                  {sum.count > 0 && <i key={sum.count}>{sum.count}</i>}
                </span>
                <div className="sf-total">
                  <small>
                    {sum.count ? `${sum.count} กล่อง${sum.discount ? ` (ฟรี ${sum.freeName})` : ""}` : "ยังไม่ได้เลือก"}
                  </small>
                  <b>{baht(shownTotal)}</b>
                </div>
                <button type="button" className="sf-cta" disabled={!sum.count || sending || !cfg.pickupLabel} onClick={goPay}>
                  {!cfg.pickupLabel ? (cfg.opensAt ? `เปิดรับ ${cfg.opensAt}` : "ปิดรับออร์เดอร์") : sending ? "กำลังสร้าง QR…" : "ไปจ่ายเงิน"}
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {step === "pay" && bill && (
        <section className="sf-sheet">
          <h2 className="sf-sheet-h">สแกนจ่ายด้วยพร้อมเพย์</h2>
          <div className="sf-amount">{baht(bill.total)}</div>
          {expired ? (
            <p className="sf-err">QR หมดอายุ หรือการจ่ายไม่สำเร็จ กดสร้าง QR ใหม่ได้เลย</p>
          ) : qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- PNG จาก canvas ต้องกดค้างบันทึกได้
            <img className="sf-qr is-gateway" src={qr} alt={`QR พร้อมเพย์ ${bill.total} บาท`} />
          ) : (
            <div className="sf-qr is-gateway is-loading" aria-label="กำลังโหลด QR" />
          )}
          {!expired && (
            <>
              <p className="sf-wait" role="status"><span className="sf-dot" aria-hidden="true" />รอเงินเข้า… จ่ายแล้วหน้านี้เปลี่ยนเอง</p>
              {qr.startsWith("data:") && (
                <a className="sf-btn is-ghost" href={qr} download={`qr-${bill.total}.png`}>บันทึกรูป QR</a>
              )}
              <p className="sf-note">สั่งจากมือถือเครื่องเดียวกับที่จะโอน: บันทึกรูป QR → เปิดแอปธนาคาร → สแกนจากรูป แล้วกลับมาหน้านี้</p>
              {cfg.banks.length > 0 && bill.total >= 20 && (
                <div className="sf-banks">
                  <p className="sf-note">หรือกดจ่ายในแอปธนาคารเลย (บนมือถือ)</p>
                  <div className="sf-bank-grid">
                    {cfg.banks.map((b) => (
                      <button key={b} type="button" className="sf-btn is-ghost" disabled={sending} onClick={() => payByBank(b)}>
                        {BANK_NAMES[b] ?? b}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
          <div className="sf-lines is-bill">
            {bill.lines.map((l) => (
              <div key={l.name}><span>{l.name} × {l.qty}</span><span>{baht(l.price * l.qty)}</span></div>
            ))}
            {bill.discount > 0 && <div><span>แลกแต้ม ฟรี {bill.freeName}</span><span>−{baht(bill.discount)}</span></div>}
            <div><span>{verb}{bill.pickupLabel} เวลา {slot}</span><span /></div>
            {cfg.branch.delivery && <div><span>ส่งที่ {address.trim()}</span><span /></div>}
          </div>
          <p className="sf-note">ยกเลิกได้ก่อน {cfg.cutoff} ของวันก่อน{cfg.branch.delivery ? "ส่ง" : "รับของ"} คืนเงินเต็มจำนวน ทักไลน์ของสาขา</p>
          {error && <p className="sf-err" role="alert">{error}</p>}
          <div className="sf-actions">
            {expired && (
              <button type="button" className="sf-btn" disabled={sending} onClick={placeOrder}>
                {sending ? "กำลังสร้าง…" : "สร้าง QR ใหม่"}
              </button>
            )}
            <button type="button" className="sf-btn is-ghost" onClick={() => { setBill(null); setStep("menu"); }}>แก้ออร์เดอร์</button>
          </div>
        </section>
      )}

      {step === "pay" && !bill && (
        <section className="sf-sheet">
          <h2 className="sf-sheet-h">สแกนจ่ายด้วยพร้อมเพย์</h2>
          <div className="sf-amount">{baht(sum.total)}</div>
          {sum.total > 0 ? (
            // eslint-disable-next-line @next/next/no-img-element -- PNG จาก route ต้องกดค้างบันทึกได้
            <img className="sf-qr" src={`/api/shop/qr?amount=${sum.total}`} width={240} height={240} alt={`QR พร้อมเพย์ ${sum.total} บาท`} />
          ) : (
            <p>ยอด 0 บาท ไม่ต้องโอน</p>
          )}
          <p className="sf-note">สั่งจากมือถือเครื่องเดียวกับที่จะโอน: กดค้างที่ QR → บันทึกรูป → เปิดแอปธนาคาร → สแกนจากรูป</p>
          <div className="sf-lines is-bill">
            {sum.lines.map((l) => (
              <div key={l.name}><span>{l.name} × {l.qty}</span><span>{baht(l.price * l.qty)}</span></div>
            ))}
            {sum.discount > 0 && <div><span>แลกแต้ม ฟรี {sum.freeName}</span><span>−{baht(sum.discount)}</span></div>}
            <div><span>{verb}{cfg.pickupLabel} เวลา {slot}</span><span /></div>
            {cfg.branch.delivery && <div><span>ส่งที่ {address.trim()}</span><span /></div>}
          </div>
          <p className="sf-note">ยกเลิกได้ก่อน {cfg.cutoff} ของวันก่อน{cfg.branch.delivery ? "ส่ง" : "รับของ"} คืนเงินเต็มจำนวน ทักไลน์ของสาขา</p>
          {error && <p className="sf-err" role="alert">{error}</p>}
          <div className="sf-actions">
            <button type="button" className="sf-btn" disabled={sending} onClick={placeOrder}>
              {sending ? "กำลังส่ง…" : "โอนแล้ว ยืนยันออร์เดอร์"}
            </button>
            <button type="button" className="sf-btn is-ghost" onClick={() => setStep("menu")}>แก้ออร์เดอร์</button>
          </div>
        </section>
      )}

      {step === "done" && placed && (
        <section className="sf-sheet sf-done">
          <h2 className="sf-stamp">รับออร์เดอร์แล้ว</h2>
          <dl className="sf-receipt">
            <div><dt>เลขออร์เดอร์</dt><dd className="is-big">{placed.orderNo}</dd></div>
            <div><dt>{verb}ของ</dt><dd>{placed.pickupLabel} เวลา {placed.slot ?? slot}</dd></div>
            {placed.code && <div><dt>รหัสลูกค้า</dt><dd>{placed.code}</dd></div>}
          </dl>
          {placed.points !== undefined ? (
            <div className="sf-card-points">
              <div className="sf-points-head">
                <span>ได้ +{placed.earned} แต้ม</span>
                <b>รวม {placed.points} แต้ม</b>
              </div>
              <div className="sf-stamps" role="img" aria-label={`สะสมแล้ว ${Math.min(placed.points, 10)} จาก 10 แต้ม`}>
                {Array.from({ length: 10 }, (_, k) => {
                  const on = Math.min(placed.points ?? 0, 10);
                  const fresh = k < on && k >= on - (placed.earned ?? 0);
                  return (
                    <i
                      key={k}
                      className={`${k < on ? "is-on" : ""}${fresh ? " is-new" : ""}`}
                      style={fresh ? { animationDelay: `${0.75 + (k - (on - (placed.earned ?? 0))) * 0.16}s` } : undefined}
                    >
                      {k === 9 && k >= on ? "ฟรี" : ""}
                    </i>
                  );
                })}
              </div>
              {placed.points >= 10 && <p className="sf-points-rule">ครบ 10 แล้ว ครั้งหน้าแลกฟรีได้ 1 กล่อง</p>}
            </div>
          ) : (
            <p className="sf-note">แต้มเข้าบัญชีแล้ว ดูแต้มได้ตอนเปิดหน้าร้านจากไลน์</p>
          )}
          <p className="sf-note">
            ร้านสรุปออร์เดอร์ตอน {cfg.cutoff} แล้ว{cfg.branch.delivery ? "นำไปส่งตามเวลาที่เลือก" : "เตรียมของให้ตามเวลาที่เลือก"}
          </p>
          <button type="button" className="sf-btn is-ghost" onClick={() => setStep("menu")}>สั่งเพิ่ม</button>
        </section>
      )}

      <footer className="sf-legal">
        <Link href={`/shop/info?from=${cfg.branch.slug}`}>ข้อมูลร้าน ช่องทางติดต่อ และนโยบายคืนเงิน</Link>
      </footer>
    </main>
  );
}
