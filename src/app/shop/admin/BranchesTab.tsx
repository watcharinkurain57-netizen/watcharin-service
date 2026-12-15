"use client";

import { useEffect, useState } from "react";
import { DAY_NAMES, api, bkkDate, cutoffText, shortDate, type Branch } from "./api";
import { Loading } from "./Loading";

/** ตั้งค่าสาขา: เปิด/ปิดรับ ส่งถึงที่ แจ้งทุกออร์เดอร์ เวลาปิดรับ เวลาเริ่มรับ วันเปิด รอบเวลา วันหยุด จุดรับของ OpenChat */
export function BranchesTab() {
  const [list, setList] = useState<Branch[] | null>(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    api<{ branches: Branch[] }>("branches")
      .then((r) => alive && setList(r.branches))
      .catch((e: Error) => alive && setErr(e.message));
    return () => {
      alive = false;
    };
  }, [tick]);

  if (!list) return <Loading err={err} onRetry={() => (setErr(""), setTick((t) => t + 1))} />;
  return (
    <section className="adm-stack">
      <p className="shop-sub">เมนูและราคาใช้ร่วมกันทุกสาขา ส่วนนี้ตั้งแยกแต่ละสาขา</p>
      {list.map((b) => (
        <BranchCard key={b.id} branch={b} onSaved={(u) => setList((l) => l?.map((x) => (x.id === u.id ? u : x)) ?? l)} />
      ))}
    </section>
  );
}

function BranchCard({ branch, onSaved }: { branch: Branch; onSaved: (b: Branch) => void }) {
  const [b, setB] = useState(branch);
  const [slots, setSlots] = useState(branch.pickup_slots.join(", "));
  const [cutoff, setCutoff] = useState(cutoffText(branch));
  // ว่าง = รับออร์เดอร์ตลอด
  const [openFrom, setOpenFrom] = useState(branch.open_from ?? "");
  const [timed, setTimed] = useState(Boolean(branch.open_from));
  const [newDate, setNewDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function save() {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const r = await api<{ branch: Branch }>("branches", {
        method: "PATCH",
        json: {
          id: b.id,
          accepting: b.accepting,
          delivery: b.delivery,
          notify_orders: b.notify_orders,
          cutoff,
          open_from: timed ? openFrom : null,
          open_days: b.open_days,
          pickup_slots: slots.split(/[\s,]+/).filter(Boolean),
          closed_dates: b.closed_dates,
          pickup_note: b.pickup_note,
          openchat_url: b.openchat_url,
        },
      });
      setB(r.branch);
      setSlots(r.branch.pickup_slots.join(", "));
      setCutoff(cutoffText(r.branch));
      setOpenFrom(r.branch.open_from ?? "");
      setTimed(Boolean(r.branch.open_from));
      onSaved(r.branch);
      setMsg("บันทึกแล้ว หน้าร้านเปลี่ยนทันที");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const toggleDay = (d: number) =>
    setB({ ...b, open_days: b.open_days.includes(d) ? b.open_days.filter((x) => x !== d) : [...b.open_days, d].sort() });
  const today = bkkDate();

  return (
    <article className="adm-card adm-branch">
      <div className="adm-branch-head">
        <h3>สาขา{b.name} <span className="adm-code">{b.code}</span></h3>
        <span className="adm-muted">ไลน์ {b.line_id || "-"}</span>
      </div>
      {b.orderLink && (
        <p className="adm-muted adm-break">
          ปุ่มสั่งอาหาร: <a href={b.orderLink} target="_blank" rel="noopener noreferrer">{b.orderLink}</a>
        </p>
      )}
      <div className="adm-actions">
        <button type="button" className={`adm-toggle${b.accepting ? " is-on" : ""}`} aria-pressed={b.accepting} onClick={() => setB({ ...b, accepting: !b.accepting })}>
          {b.accepting ? "✓ เปิดรับออร์เดอร์" : "ปิดรับออร์เดอร์"}
        </button>
        <button type="button" className={`adm-toggle${b.delivery ? " is-on" : ""}`} aria-pressed={b.delivery} onClick={() => setB({ ...b, delivery: !b.delivery })}>
          {b.delivery ? "✓ ส่งถึงที่" : "ลูกค้ามารับเอง"}
        </button>
        <button type="button" className={`adm-toggle${b.notify_orders ? " is-on" : ""}`} aria-pressed={b.notify_orders} onClick={() => setB({ ...b, notify_orders: !b.notify_orders })}>
          {b.notify_orders ? "✓ แจ้งเข้าไลน์ทุกออร์เดอร์" : "สรุปเข้าไลน์วันละครั้ง"}
        </button>
      </div>
      <p className="adm-muted">
        {b.notify_orders
          ? `ออร์เดอร์ที่จ่ายแล้วเด้งเข้าไลน์ทันที และยังสรุปหลังปิดรับ ${cutoffText(b)} เหมือนเดิม · ใช้โควตาไลน์ออร์เดอร์ละ 1 ข้อความ ใกล้หมดจะหยุดแจ้งเอง เก็บไว้ให้สรุปรายวัน`
          : `สรุปออร์เดอร์เข้าไลน์หลังปิดรับ ${cutoffText(b)} วันที่มีคนสั่ง`}
      </p>
      {!b.accepting && (
        <p className="adm-muted">สาขาที่ปิดรับไม่โชว์ในหน้าเลือกสาขาและหน้าข้อมูลร้าน ลูกค้าที่กดจากไลน์ของสาขานี้จะเห็นว่าปิดรับ พร้อมปุ่มไปสาขาที่เปิดอยู่</p>
      )}
      <div className="adm-form">
        <label>
          ปิดรับออร์เดอร์ของวันถัดไปตอน
          <input type="time" value={cutoff} required onChange={(e) => setCutoff(e.target.value)} />
        </label>
        <div>
          <span className="adm-label">เวลาเริ่มรับออร์เดอร์</span>
          <div className="adm-actions">
            <button type="button" className={`adm-toggle${timed ? " is-on" : ""}`} aria-pressed={timed} onClick={() => { setTimed(!timed); if (!openFrom) setOpenFrom("08:00"); }}>
              {timed ? "✓ ตั้งเวลาเริ่มรับ" : "รับออร์เดอร์ตลอดวัน"}
            </button>
            {timed && <input type="time" aria-label="เริ่มรับออร์เดอร์ตอน" value={openFrom} required onChange={(e) => setOpenFrom(e.target.value)} />}
          </div>
          <p className="adm-muted">
            {timed && openFrom
              ? `ลูกค้าสั่งได้ ${openFrom}-${cutoff} นอกเวลานี้หน้าร้านขึ้นว่ายังไม่เปิดรับ`
              : `ลูกค้าสั่งได้ทั้งวัน ออร์เดอร์หลัง ${cutoff} ไปรอบถัดไป`}
          </p>
        </div>
        <fieldset className="adm-days">
          <legend>วันที่{b.delivery ? "ส่ง" : "รับของ"}ได้</legend>
          {DAY_NAMES.map((name, d) => (
            <button key={d} type="button" className={b.open_days.includes(d) ? "is-on" : ""} aria-pressed={b.open_days.includes(d)} onClick={() => toggleDay(d)}>
              {name}
            </button>
          ))}
        </fieldset>
        <label>
          รอบเวลา{b.delivery ? "ส่ง" : "รับ"} (คั่นด้วยจุลภาค)
          <input value={slots} placeholder="18:00, 18:30, 19:00" onChange={(e) => setSlots(e.target.value)} />
        </label>
        <div>
          <span className="adm-label">วันหยุดพิเศษ</span>
          <div className="adm-dates">
            {b.closed_dates.filter((d) => d >= today).map((d) => (
              <span key={d} className="adm-date">
                {shortDate(d)}
                <button type="button" aria-label={`เอาวันหยุด ${d} ออก`} onClick={() => setB({ ...b, closed_dates: b.closed_dates.filter((x) => x !== d) })}>×</button>
              </span>
            ))}
            <input type="date" aria-label="เพิ่มวันหยุด" min={today} value={newDate} onChange={(e) => setNewDate(e.target.value)} />
            <button
              type="button"
              className="shop-link"
              disabled={!newDate}
              onClick={() => {
                if (newDate && !b.closed_dates.includes(newDate)) setB({ ...b, closed_dates: [...b.closed_dates, newDate].sort() });
                setNewDate("");
              }}
            >
              เพิ่มวันหยุด
            </button>
          </div>
        </div>
        {!b.delivery && (
          <label>
            จุดรับของ (โชว์บนหน้าร้าน)
            <input value={b.pickup_note} maxLength={120} placeholder="เช่น ล็อบบี้ชั้น 1" onChange={(e) => setB({ ...b, pickup_note: e.target.value })} />
          </label>
        )}
        <label>
          ลิงก์ OpenChat ของสาขา (ไม่บังคับ)
          <input value={b.openchat_url} inputMode="url" placeholder="https://line.me/ti/g2/…" onChange={(e) => setB({ ...b, openchat_url: e.target.value })} />
        </label>
        <div className="adm-actions">
          <button type="button" className="shop-btn" disabled={busy} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึกสาขานี้"}</button>
          {msg && <span className="adm-ok" role="status">{msg}</span>}
        </div>
        {err && <p className="shop-err" role="alert">{err}</p>}
      </div>
    </article>
  );
}
