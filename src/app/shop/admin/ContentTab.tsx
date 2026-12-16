"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  KINDS,
  LIMITS,
  STATUSES,
  hasBlanks,
  longDay,
  monthGrid,
  monthText,
  plusDays,
  plusMonths,
  type ContentPost,
  type Kind,
  type Status,
} from "@/lib/shop/content";
import { api, bkkDate, bkkDateTime, shortDate, shrinkImage } from "./api";
import { Loading } from "./Loading";

type Data = { today: string; posts: ContentPost[]; ideas: ContentPost[]; soon: ContentPost[] };

/** ที่เปิดอยู่ในหน้าต่างซ้อน: วันในปฏิทิน หรือไอเดียหนึ่งเรื่อง */
type Open = { day: string } | { idea: string } | null;

type Draft = {
  id: string | null;
  /** "" = เก็บในคลังไอเดีย */
  post_date: string;
  title: string;
  kind: Kind;
  caption: string;
  shot_note: string;
  note: string;
  /** โพสต์ใหม่: เลื่อนโพสต์ที่ยังไม่ลงตั้งแต่วันนั้นออกไป 1 วัน */
  shift: boolean;
  file: File | null;
};

const DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const KIND_KEYS = Object.keys(KINDS) as Kind[];
const STATUS_KEYS = Object.keys(STATUSES) as Status[];

const blankDraft = (post_date: string): Draft => ({
  id: null,
  post_date,
  title: "",
  kind: "order",
  caption: "",
  shot_note: "",
  note: "",
  shift: false,
  file: null,
});

const toDraft = (p: ContentPost): Draft => ({
  id: p.id,
  post_date: p.post_date ?? "",
  title: p.title,
  kind: p.kind,
  caption: p.caption,
  shot_note: p.shot_note,
  note: p.note,
  shift: false,
  file: null,
});

/** เลยวันแล้วแต่ยังไม่ได้ลง */
const missed = (p: ContentPost, today: string) =>
  Boolean(p.post_date && p.post_date < today && (p.status === "plan" || p.status === "ready"));

/** ลิงก์กดได้ · ช่องที่ยังต้องเติม ([จำนวนวัน], __) เป็นแถบเหลือง */
function Caption({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  const re = /(https?:\/\/[^\s]+)|(\[[^\]\n]{1,40}\]|_{2,})/g;
  let at = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > at) parts.push(text.slice(at, i));
    parts.push(
      m[1] ? (
        <a key={i} href={m[1]} target="_blank" rel="noreferrer">{m[1]}</a>
      ) : (
        <mark key={i}>{m[2]}</mark>
      ),
    );
    at = i + m[0].length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

/** หน้าตาตอนลูกค้าเห็นในแชทไลน์: รูป 1 ข้อความ + แคปชั่น 1 ข้อความ (บรอดแคสต์ครั้งเดียวนับ 1 ข้อความต่อคน) */
function LinePreview({ p }: { p: ContentPost }) {
  return (
    <figure className="cc-line" aria-label={`ตัวอย่างโพสต์ ${p.title} ในไลน์`}>
      <span className="cc-line-day">{p.post_date ? shortDate(p.post_date) : "คลังไอเดีย"}</span>
      <div className="cc-line-row">
        {/* eslint-disable-next-line @next/next/no-img-element -- รูปโปรไฟล์ร้าน เล็กมาก */}
        <img className="cc-line-av" src="/shop/content/avatar.jpg" alt="" width={36} height={36} />
        <div className="cc-line-msgs">
          <span className="cc-line-name">แซลดอง กุ้งแช่</span>
          {p.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- รูปจาก Storage/โค้ดเว็บ
            <img className="cc-line-img" src={p.image_url} alt={`รูปของโพสต์ ${p.title}`} loading="lazy" />
          ) : (
            <div className="cc-line-noimg">
              <b>ยังไม่มีรูป</b>
              {p.shot_note && <span>ต้องใช้: {p.shot_note}</span>}
            </div>
          )}
          {p.caption ? (
            <p className="cc-line-text"><Caption text={p.caption} /></p>
          ) : (
            <p className="cc-line-text is-empty">ยังไม่มีแคปชั่น</p>
          )}
        </div>
      </div>
    </figure>
  );
}

/** ช่องเล็กในปฏิทิน: รูปโพสต์ หรือสีตามประเภท + เครื่องหมายสถานะ */
function Tile({ p, today }: { p: ContentPost; today: string }) {
  const mark = p.status === "posted" ? "posted" : missed(p, today) ? "missed" : p.status;
  return (
    <span className={`cc-tile is-${p.kind}${p.status === "skipped" ? " is-skip" : ""}`}>
      {p.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- ภาพย่อในปฏิทิน
        <img src={p.image_url} alt="" loading="lazy" />
      ) : (
        <span className="cc-tile-icon" aria-hidden="true">{KINDS[p.kind].icon}</span>
      )}
      <i className={`cc-mark is-${mark}`} aria-hidden="true">{mark === "posted" ? "✓" : mark === "missed" ? "!" : ""}</i>
    </span>
  );
}

function StatusChip({ p, today }: { p: ContentPost; today: string }) {
  if (missed(p, today)) return <span className="cc-chip is-missed">เลยวันแล้ว ยังไม่ลง</span>;
  return <span className={`cc-chip is-${p.status}`}>{STATUSES[p.status]}</span>;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // เบราว์เซอร์ในแอปไลน์บางรุ่นไม่ให้ใช้ clipboard API
    const t = document.createElement("textarea");
    t.value = text;
    t.setAttribute("readonly", "");
    t.style.position = "fixed";
    t.style.opacity = "0";
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  }
}

/** ปฏิทินคอนเทนต์ไลน์: วันนี้/พรุ่งนี้ลงอะไร · ทั้งเดือน · พรีวิวแบบในไลน์ · แก้ ย้ายวัน แทรก ติ๊กว่าลงแล้ว · คลังไอเดีย */
export function ContentTab() {
  const [month, setMonth] = useState(() => bkkDate().slice(0, 7));
  const [view, setView] = useState<"cal" | "list">("cal");
  const [data, setData] = useState<Data | null>(null);
  const [loaded, setLoaded] = useState("");
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<Open>(null);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetErr, setSheetErr] = useState("");
  const [flash, setFlash] = useState("");
  /** วันที่จะเอาไอเดียไปลง + เลื่อนที่เหลือไหม */
  const [useOn, setUseOn] = useState({ day: "", shift: true });
  const [pickIdea, setPickIdea] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  /** เดือนที่กำลังดูล่าสุด — โหลดที่ช้ากว่าการเปลี่ยนเดือนไม่ทับของใหม่ */
  const shown = useRef(month);

  const grid = useMemo(() => monthGrid(month), [month]);

  /** โหลดโพสต์ของเดือนนั้น (ช่องปฏิทินทั้งตาราง) */
  async function load(m: string) {
    const g = monthGrid(m);
    const d = await api<Data>(`content?from=${g[0]}&to=${g[g.length - 1]}`);
    if (shown.current !== m) return;
    setData(d);
    setLoaded(m);
    setErr("");
  }

  useEffect(() => {
    shown.current = month;
    load(month).catch((e: Error) => shown.current === month && setErr(e.message));
  }, [month, tick]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, data]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(""), 2200);
    return () => clearTimeout(t);
  }, [flash]);

  const today = data?.today ?? bkkDate();
  const byDay = useMemo(() => {
    const m = new Map<string, ContentPost[]>();
    for (const p of data?.posts ?? []) {
      if (!p.post_date) continue;
      m.set(p.post_date, [...(m.get(p.post_date) ?? []), p]);
    }
    return m;
  }, [data]);

  if (!data) return <Loading err={err} onRetry={() => (setErr(""), setTick((t) => t + 1))} />;
  /** เปลี่ยนเดือนแล้วยังโหลดไม่เสร็จ (โพสต์ที่มีอยู่ยังโชว์ตามวันที่จริง) */
  const loading = loaded !== month;

  const thisMonth = today.slice(0, 7);
  const soonOn = (day: string) => data.soon.filter((p) => p.post_date === day);
  const all = [...data.posts, ...data.ideas, ...data.soon];
  const find = (id: string) => all.find((p) => p.id === id);
  const dayPosts = open && "day" in open ? (byDay.get(open.day) ?? soonOn(open.day)) : [];
  const idea = open && "idea" in open ? find(open.idea) : undefined;
  const monthPosts = data.posts.filter((p) => p.post_date?.startsWith(month));
  const postedCount = monthPosts.filter((p) => p.status === "posted").length;

  function close() {
    setOpen(null);
    setEdit(null);
    setPickIdea(false);
    setSheetErr("");
  }

  function openDay(day: string) {
    setSheetErr("");
    setFlash("");
    setEdit(null);
    setPickIdea(false);
    setUseOn({ day, shift: true });
    setOpen({ day });
  }

  function openIdea(p: ContentPost) {
    setSheetErr("");
    setFlash("");
    setEdit(null);
    setUseOn({ day: today, shift: true });
    setOpen({ idea: p.id });
  }

  /** ทำแล้วโหลดใหม่ (รอให้ข้อมูลใหม่มาก่อนปลดปุ่ม) · ไม่สำเร็จ = ขึ้นข้อความในหน้าต่าง */
  async function run(fn: () => Promise<unknown>, done?: string): Promise<boolean> {
    setBusy(true);
    setSheetErr("");
    try {
      await fn();
      await load(shown.current).catch(() => setTick((t) => t + 1));
      if (done) setFlash(done);
      return true;
    } catch (e) {
      setSheetErr((e as Error).message);
      if (!open) setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const setStatus = (p: ContentPost, status: Status) =>
    run(() => api("content", { method: "PATCH", json: { id: p.id, status } }), status === "posted" ? "บันทึกว่าลงแล้ว" : undefined);

  async function save() {
    if (!edit) return;
    const d = edit;
    const fields = {
      post_date: d.post_date || null,
      title: d.title,
      kind: d.kind,
      caption: d.caption,
      shot_note: d.shot_note,
      note: d.note,
    };
    const ok = await run(async () => {
      const r = d.id
        ? await api<{ post: ContentPost }>("content", { method: "PATCH", json: { id: d.id, ...fields } })
        : await api<{ post: ContentPost }>("content", { method: "POST", json: { ...fields, shift: d.shift } });
      if (d.file) {
        const jpeg = await shrinkImage(d.file, 1600);
        await api(`content/image?id=${r.post.id}`, { body: jpeg, type: "image/jpeg" });
      }
      // ลงวันแล้ว (ย้ายวัน / ไอเดียได้วันที่) = เปิดวันนั้นต่อ จะได้เห็นว่าไปอยู่ตรงไหน
      if (fields.post_date && !(open && "day" in open && fields.post_date === open.day)) {
        setOpen({ day: fields.post_date });
        if (fields.post_date.slice(0, 7) !== month) setMonth(fields.post_date.slice(0, 7));
      }
      if (!fields.post_date && !d.id) close();
    }, "บันทึกแล้ว");
    if (ok) setEdit(null);
  }

  async function remove(p: ContentPost) {
    if (!window.confirm(`ลบโพสต์ "${p.title}"?`)) return;
    if (await run(() => api(`content?id=${p.id}`, { method: "DELETE" }), "ลบแล้ว")) {
      setEdit(null);
      if (open && "idea" in open) close();
    }
  }

  async function placeIdea(p: ContentPost, day: string, shift: boolean) {
    if (!day) return setSheetErr("เลือกวันที่จะลงก่อน");
    const ok = await run(() => api("content", { method: "PATCH", json: { id: p.id, post_date: day, shift } }), "ใส่ลงปฏิทินแล้ว");
    if (ok) {
      if (day.slice(0, 7) !== month) setMonth(day.slice(0, 7));
      setPickIdea(false);
      setOpen({ day });
    }
  }

  const shiftFrom = (day: string, days: number) =>
    run(() => api("content", { method: "POST", json: { action: "shift", from: day, days } }), days > 0 ? "เลื่อนออกไป 1 วันแล้ว" : "ดึงกลับ 1 วันแล้ว");

  async function copy(p: ContentPost) {
    setFlash((await copyText(p.caption)) ? "คัดลอกแคปชั่นแล้ว ไปวางในไลน์ได้เลย" : "คัดลอกไม่ได้ กดค้างที่ข้อความแล้วเลือกคัดลอกแทน");
  }

  const form = (
    d: Draft,
    existing?: ContentPost,
  ) => (
    <div className="adm-form cc-form">
      <div className="adm-row2">
        <label>
          วันที่ลง
          <input type="date" value={d.post_date} onChange={(e) => setEdit({ ...d, post_date: e.target.value })} />
        </label>
        <label>
          ประเภท
          <select value={d.kind} onChange={(e) => setEdit({ ...d, kind: e.target.value as Kind })}>
            {KIND_KEYS.map((k) => <option key={k} value={k}>{KINDS[k].icon} {KINDS[k].label}</option>)}
          </select>
        </label>
      </div>
      {!d.post_date && <p className="adm-muted">ไม่ใส่วันที่ = เก็บไว้ในคลังไอเดีย</p>}
      <label>
        หัวข้อ
        <input value={d.title} maxLength={LIMITS.title} placeholder="เช่น เมนูเด่น แซลมอนดอง" onChange={(e) => setEdit({ ...d, title: e.target.value })} />
      </label>
      <label>
        แคปชั่น (ข้อความที่ส่งในไลน์)
        <textarea rows={7} value={d.caption} maxLength={LIMITS.caption} onChange={(e) => setEdit({ ...d, caption: e.target.value })} />
        <span className="adm-muted cc-count">{d.caption.length.toLocaleString("en-US")} / {LIMITS.caption.toLocaleString("en-US")}</span>
      </label>
      <label>
        ภาพที่ต้องใช้ / สิ่งที่ต้องถ่าย
        <input value={d.shot_note} maxLength={LIMITS.shot_note} placeholder="เช่น ถ้วยกุ้งแช่ + มะนาวผ่าครึ่ง" onChange={(e) => setEdit({ ...d, shot_note: e.target.value })} />
      </label>
      <label>
        {d.post_date ? "หมายเหตุ" : "ใช้ตอนไหน / หมายเหตุ"}
        <input value={d.note} maxLength={LIMITS.note} onChange={(e) => setEdit({ ...d, note: e.target.value })} />
      </label>
      <div className="adm-photo-row">
        <label className="shop-btn is-ghost adm-file">
          {d.file ? "เปลี่ยนรูปที่เลือก" : existing?.image_url ? "เปลี่ยนรูป" : "ใส่รูป"}
          <input type="file" accept="image/*" disabled={busy} onChange={(e) => setEdit({ ...d, file: e.target.files?.[0] ?? null })} />
        </label>
        {d.file && <span className="adm-muted">{d.file.name}</span>}
        {existing?.image_url && !d.file && (
          <button
            type="button"
            className="shop-link"
            disabled={busy}
            onClick={() => run(() => api("content", { method: "PATCH", json: { id: existing.id, image_url: "" } }), "เอารูปออกแล้ว")}
          >
            เอารูปออก
          </button>
        )}
      </div>
      {!d.id && d.post_date && (
        <label className="shop-check">
          <input type="checkbox" checked={d.shift} onChange={(e) => setEdit({ ...d, shift: e.target.checked })} />
          <span>แทรกแล้วเลื่อนโพสต์ที่ยังไม่ลงตั้งแต่วันนี้ออกไป 1 วัน</span>
        </label>
      )}
      <div className="adm-actions">
        <button type="button" className="shop-btn" disabled={busy || !d.title.trim()} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
        <button type="button" className="shop-btn is-ghost" disabled={busy} onClick={() => setEdit(null)}>ยกเลิก</button>
        {existing && <button type="button" className="shop-link adm-cancel" disabled={busy} onClick={() => remove(existing)}>ลบโพสต์</button>}
      </div>
    </div>
  );

  const card = (p: ContentPost) => (
    <article key={p.id} className="cc-post">
      <h3 className="cc-post-title">{p.title}</h3>
      <LinePreview p={p} />
      {edit?.id === p.id ? (
        form(edit, p)
      ) : (
        <div className="cc-post-info">
          <div className="adm-badges">
            <span className="adm-badge">{KINDS[p.kind].icon} {KINDS[p.kind].label}</span>
            {missed(p, today) && <StatusChip p={p} today={today} />}
            {p.status === "posted" && p.posted_at && <span className="adm-muted">กดเมื่อ {bkkDateTime(p.posted_at)}</span>}
          </div>
          {hasBlanks(p.caption) && <p className="adm-warn cc-blank">แคปชั่นยังมีช่องที่ต้องเติม (แถบเหลือง) แก้ก่อนลง</p>}
          {p.image_url && p.shot_note && <p className="adm-muted">ภาพ: {p.shot_note}</p>}
          {p.note && <p className="adm-muted">{p.post_date ? "หมายเหตุ" : "ใช้ตอนไหน"}: {p.note}</p>}
          {p.post_date && (
            <div className="cc-status" role="group" aria-label="สถานะ">
              {STATUS_KEYS.map((s) => (
                <button key={s} type="button" className={p.status === s ? `is-on is-${s}` : ""} aria-pressed={p.status === s} disabled={busy} onClick={() => p.status !== s && setStatus(p, s)}>
                  {s === "posted" ? "✓ " : ""}{STATUSES[s]}
                </button>
              ))}
            </div>
          )}
          <div className="adm-actions">
            {p.caption && <button type="button" className="adm-toggle" onClick={() => copy(p)}>คัดลอกแคปชั่น</button>}
            {p.image_url && (
              <a className="adm-toggle cc-a" href={p.image_url} download target="_blank" rel="noreferrer">บันทึกรูป</a>
            )}
            <button type="button" className="shop-link" onClick={() => (setSheetErr(""), setEdit(toDraft(p)))}>แก้</button>
          </div>
        </div>
      )}
    </article>
  );

  return (
    <section className="adm-stack cc">
      <article className="adm-card cc-today">
        <h3>วันนี้ · {shortDate(today)}</h3>
        {soonOn(today).length ? (
          soonOn(today).map((p) => (
            <div key={p.id} className="cc-today-row">
              <button type="button" className="cc-today-open" onClick={() => openDay(today)}>
                <Tile p={p} today={today} />
                <span className="cc-today-text">
                  <b>{p.title}</b>
                  <StatusChip p={p} today={today} />
                </span>
              </button>
              {p.status !== "posted" && p.status !== "skipped" && (
                <button type="button" className="shop-btn cc-done" disabled={busy} onClick={() => setStatus(p, "posted")}>✓ ลงแล้ว</button>
              )}
            </div>
          ))
        ) : (
          <p className="shop-sub">
            วันนี้ยังไม่มีโพสต์{" "}
            <button type="button" className="shop-link" onClick={() => (openDay(today), setEdit(blankDraft(today)))}>+ เพิ่ม</button>
          </p>
        )}
        <p className="cc-tomorrow">
          <span>พรุ่งนี้</span>{" "}
          <button type="button" className="shop-link" onClick={() => openDay(plusDays(today, 1))}>
            {soonOn(plusDays(today, 1)).map((p) => p.title).join(" · ") || "ยังไม่มีโพสต์"}
          </button>
        </p>
      </article>

      <div className="cc-nav">
        <button type="button" className="cc-arrow" aria-label="เดือนก่อน" onClick={() => setMonth(plusMonths(month, -1))}>‹</button>
        <h2 aria-live="polite">{monthText(month)}</h2>
        <button type="button" className="cc-arrow" aria-label="เดือนถัดไป" onClick={() => setMonth(plusMonths(month, 1))}>›</button>
        {month !== thisMonth && <button type="button" className="shop-link" onClick={() => setMonth(thisMonth)}>กลับเดือนนี้</button>}
        <div className="adm-chips cc-view">
          <button type="button" className={view === "cal" ? "is-on" : ""} aria-pressed={view === "cal"} onClick={() => setView("cal")}>ปฏิทิน</button>
          <button type="button" className={view === "list" ? "is-on" : ""} aria-pressed={view === "list"} onClick={() => setView("list")}>รายการ</button>
        </div>
      </div>
      <p className="adm-muted cc-sum">
        {loading ? "กำลังโหลด…" : `เดือนนี้ ${monthPosts.length} โพสต์ · ลงแล้ว ${postedCount}`}
      </p>
      {err && <p className="shop-err" role="alert">{err}</p>}

      {view === "cal" ? (
        <div className="cc-cal">
          {DOW.map((d) => <span key={d} className="cc-dow">{d}</span>)}
          {grid.map((day) => {
            const list = byDay.get(day) ?? [];
            const cls = ["cc-day", day.startsWith(month) ? "" : "is-out", day === today ? "is-today" : "", day < today ? "is-past" : ""]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={day}
                type="button"
                className={cls}
                aria-label={`${longDay(day)}: ${list.map((p) => `${p.title} (${STATUSES[p.status]})`).join(", ") || "ยังไม่มีโพสต์"}`}
                onClick={() => openDay(day)}
              >
                <span className="cc-num">{Number(day.slice(8))}</span>
                {list[0] ? <Tile p={list[0]} today={today} /> : <span className="cc-empty" aria-hidden="true">+</span>}
                {list[0] && <span className="cc-title">{list[0].title}</span>}
                {list.length > 1 && <span className="cc-more">+{list.length - 1}</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <ul className="cc-list">
          {monthPosts.length === 0 && <li className="shop-sub">เดือนนี้ยังไม่มีโพสต์</li>}
          {monthPosts.map((p) => (
            <li key={p.id}>
              <button type="button" className={`cc-list-row${p.post_date === today ? " is-today" : ""}`} onClick={() => openDay(p.post_date!)}>
                <span className="cc-list-date">{shortDate(p.post_date!)}</span>
                <Tile p={p} today={today} />
                <span className="cc-today-text">
                  <b>{p.title}</b>
                  <StatusChip p={p} today={today} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ul className="cc-legend" aria-label="สัญลักษณ์">
        <li><i className="cc-mark is-posted">✓</i> ลงแล้ว</li>
        <li><i className="cc-mark is-ready" /> เตรียมภาพแล้ว</li>
        <li><i className="cc-mark is-plan" /> วางแผน</li>
        <li><i className="cc-mark is-missed">!</i> เลยวันแล้วยังไม่ลง</li>
      </ul>

      <details className="adm-card cc-ideas">
        <summary>
          <b>คลังไอเดีย ({data.ideas.length})</b>
          <span className="adm-muted"> ไว้หยิบมาแทรกตอนมีข่าวหรือเทรนด์</span>
        </summary>
        <ul className="cc-idea-list">
          {data.ideas.map((p) => (
            <li key={p.id}>
              <button type="button" className="cc-idea-row" onClick={() => openIdea(p)}>
                <span aria-hidden="true">{KINDS[p.kind].icon}</span>
                <span className="cc-today-text">
                  <b>{p.title}</b>
                  {p.note && <span className="adm-muted">{p.note}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="shop-btn is-ghost"
          onClick={() => {
            setSheetErr("");
            setEdit(blankDraft(""));
            setOpen({ idea: "new" });
          }}
        >
          + เพิ่มไอเดีย
        </button>
      </details>

      <p className="adm-muted">
        วิธีลง: เปิดแอป LINE Official Account → บรอดแคสต์ → ใส่รูป (กด “บันทึกรูป”) และวางแคปชั่น (กด “คัดลอกแคปชั่น”) แล้วกลับมากด “ลงแล้ว”
      </p>

      {flash && !open && <p className="cc-flash" role="status">{flash}</p>}

      <dialog ref={dialog} className="cc-sheet" onClose={close} aria-label={open && "day" in open ? longDay(open.day) : "ไอเดีย"}>
        {open && (
          <div className="cc-sheet-in">
            <header className="cc-sheet-head">
              <h2>{"day" in open ? longDay(open.day) : open.idea === "new" ? "เพิ่มไอเดีย" : "ไอเดียในคลัง"}</h2>
              <button type="button" className="cc-x" aria-label="ปิด" onClick={close}>✕</button>
            </header>
            {sheetErr && <p className="shop-err" role="alert">{sheetErr}</p>}

            {"day" in open && (
              <>
                {dayPosts.length === 0 && !edit && <p className="shop-sub">วันนี้ยังไม่มีโพสต์</p>}
                {dayPosts.map(card)}
                {edit && !edit.id && (
                  <article className="cc-post">
                    <h3 className="adm-h">เพิ่มโพสต์</h3>
                    {form(edit)}
                  </article>
                )}
                {!edit && (
                  <div className="cc-sheet-tools">
                    <div className="adm-actions">
                      <button type="button" className="shop-btn" onClick={() => (setSheetErr(""), setEdit({ ...blankDraft(open.day), shift: dayPosts.length > 0 }))}>+ เพิ่มโพสต์วันนี้</button>
                      {data.ideas.length > 0 && (
                        <button type="button" className="shop-btn is-ghost" aria-expanded={pickIdea} onClick={() => setPickIdea(!pickIdea)}>หยิบจากคลังไอเดีย</button>
                      )}
                    </div>
                    {pickIdea && (
                      <div className="cc-pick">
                        <label className="shop-check">
                          <input type="checkbox" checked={useOn.shift} onChange={(e) => setUseOn({ ...useOn, shift: e.target.checked })} />
                          <span>เลื่อนโพสต์ที่ยังไม่ลงตั้งแต่วันนี้ออกไป 1 วัน</span>
                        </label>
                        <ul className="cc-idea-list">
                          {data.ideas.map((p) => (
                            <li key={p.id}>
                              <button type="button" className="cc-idea-row" disabled={busy} onClick={() => placeIdea(p, open.day, useOn.shift)}>
                                <span aria-hidden="true">{KINDS[p.kind].icon}</span>
                                <span className="cc-today-text">
                                  <b>{p.title}</b>
                                  {p.note && <span className="adm-muted">{p.note}</span>}
                                </span>
                                <span className="cc-use">ใช้</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <p className="adm-muted cc-shift">
                      โพสต์ที่ยังไม่ลงตั้งแต่วันนี้ทั้งหมด{" "}
                      <button type="button" className="shop-link" disabled={busy} onClick={() => shiftFrom(open.day, 1)}>เลื่อนออกไป 1 วัน</button>
                      {" · "}
                      <button type="button" className="shop-link" disabled={busy} onClick={() => shiftFrom(open.day, -1)}>ดึงกลับ 1 วัน</button>
                    </p>
                  </div>
                )}
              </>
            )}

            {"idea" in open && open.idea === "new" && edit && <article className="cc-post">{form(edit)}</article>}
            {"idea" in open && idea && (
              <>
                {edit?.id !== idea.id && (
                  <div className="cc-pick">
                    <h3 className="adm-h">เอาไปลงวันไหน</h3>
                    <input type="date" aria-label="วันที่จะลง" value={useOn.day} onChange={(e) => setUseOn({ ...useOn, day: e.target.value })} />
                    <label className="shop-check">
                      <input type="checkbox" checked={useOn.shift} onChange={(e) => setUseOn({ ...useOn, shift: e.target.checked })} />
                      <span>เลื่อนโพสต์ที่ยังไม่ลงตั้งแต่วันนั้นออกไป 1 วัน</span>
                    </label>
                    <button type="button" className="shop-btn" disabled={busy || !useOn.day} onClick={() => placeIdea(idea, useOn.day, useOn.shift)}>
                      ใส่ลงปฏิทิน
                    </button>
                  </div>
                )}
                {card(idea)}
              </>
            )}
            {"idea" in open && open.idea !== "new" && !idea && <p className="shop-sub">ไอเดียนี้ถูกใช้หรือลบไปแล้ว</p>}
            {flash && <p className="cc-flash" role="status">{flash}</p>}
          </div>
        )}
      </dialog>
    </section>
  );
}
