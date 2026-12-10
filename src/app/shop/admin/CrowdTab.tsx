"use client";

import { useEffect, useState } from "react";
import { api, bkkDateTime } from "./api";
import { Loading } from "./Loading";

type Run = { jobname: string; status: string; start_time: string; message: string | null };
type Err = { at: string; coin: string | null; kind: string | null; status: number | null; message: string | null };
type Fresh = { coin: string; last_ts: string; last_write: string; writes_24h: number };
type Hour = {
  coin: string;
  ts: string;
  price: number | null;
  bn_retail_long_pct: number | null;
  bn_top_position_long_pct: number | null;
  bn_gap_pts: number | null;
  gate_gap_pts: number | null;
  funding_rate: number | null;
  fut_small_net_pct: number | null;
  fut_large_net_pct: number | null;
  fut_n_large: number | null;
};
type Monitor = { generated_at: string; pending: number; runs: Run[]; errors: Err[]; freshness: Fresh[]; hourly: Hour[] };

const num = (v: number | null | undefined, d = 1) => (v == null ? "-" : v.toFixed(d));

/** ระบบเก็บข้อมูล crowd (รายย่อย vs รายใหญ่) — ดึงจาก Binance / Gate.io ทุกชั่วโมงใน Supabase */
export function CrowdTab() {
  const [d, setD] = useState<Monitor | null>(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    api<Monitor>("crowd")
      .then((r) => alive && setD(r))
      .catch((e: Error) => alive && setErr(e.message));
    return () => {
      alive = false;
    };
  }, [tick]);

  if (!d) return <Loading err={err} onRetry={() => (setErr(""), setTick((t) => t + 1))} />;

  const lastWrite = d.freshness.reduce<string | null>((a, f) => (!a || f.last_write > a ? f.last_write : a), null);
  const staleMin = lastWrite ? Math.round((Date.parse(d.generated_at) - Date.parse(lastWrite)) / 60000) : null;
  const lastFire = d.runs.find((r) => r.jobname === "crowd-fire");
  const healthy = staleMin != null && staleMin < 80 && d.errors.length === 0;

  return (
    <section className="adm-stack">
      <p className="shop-sub">ดึงข้อมูลสาธารณะทุกชั่วโมง (นาทีที่ 2 UTC = 7:02, 8:02 … เวลาไทย) · เวลาในหน้านี้เป็นเวลาไทย</p>
      <div className="adm-tiles">
        <div className="adm-tile">
          <span>สถานะ</span>
          <b>{healthy ? "ปกติ" : "ต้องตรวจ"}</b>
          <span>คิวค้าง {d.pending}</span>
        </div>
        <div className="adm-tile">
          <span>เขียนข้อมูลล่าสุด</span>
          <b>{staleMin == null ? "-" : `${staleMin} นาที`}</b>
          <span>ที่แล้ว</span>
        </div>
        <div className="adm-tile">
          <span>รอบดึงล่าสุด</span>
          <b>{lastFire ? lastFire.status : "-"}</b>
          <span>{lastFire ? bkkDateTime(lastFire.start_time) : "ยังไม่มี"}</span>
        </div>
        <div className="adm-tile">
          <span>error 48 ชม.</span>
          <b>{d.errors.length}</b>
          <span>รายการ</span>
        </div>
      </div>

      <div className="adm-card">
        <h3>ความสดของข้อมูล</h3>
        <table className="adm-table">
          <thead>
            <tr><th>เหรียญ</th><th>ชั่วโมงล่าสุด</th><th>เขียนล่าสุด</th><th>แถว 24 ชม.</th></tr>
          </thead>
          <tbody>
            {d.freshness.map((f) => (
              <tr key={f.coin}>
                <td>{f.coin}</td>
                <td>{bkkDateTime(f.last_ts)}</td>
                <td>{bkkDateTime(f.last_write)}</td>
                <td>{f.writes_24h}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="adm-card">
        <h3>รายชั่วโมง 48 ชม.</h3>
        <p className="shop-sub">
          ช่องว่าง = รายย่อย Long% ลบ รายใหญ่ Long% (บวก = รายย่อยมองขึ้นมากกว่า) · ไม้เล็ก/ไม้ใหญ่ = แรงซื้อสุทธิ % ·
          n = จำนวนไม้ใหญ่ในตัวอย่าง (น้อย = เชื่อได้น้อย)
        </p>
        <div style={{ overflowX: "auto" }}>
          <table className="adm-table">
            <thead>
              <tr>
                <th>เวลา</th><th>เหรียญ</th><th>ราคา</th><th>รายย่อย L%</th><th>รายใหญ่ L%</th>
                <th>ช่องว่าง BN</th><th>ช่องว่าง Gate</th><th>Funding %</th><th>ไม้เล็ก</th><th>ไม้ใหญ่</th><th>n</th>
              </tr>
            </thead>
            <tbody>
              {d.hourly.map((h) => (
                <tr key={`${h.ts}-${h.coin}`}>
                  <td>{bkkDateTime(h.ts)}</td>
                  <td>{h.coin}</td>
                  <td>{num(h.price, 2)}</td>
                  <td>{num(h.bn_retail_long_pct)}</td>
                  <td>{num(h.bn_top_position_long_pct)}</td>
                  <td>{num(h.bn_gap_pts)}</td>
                  <td>{num(h.gate_gap_pts)}</td>
                  <td>{h.funding_rate == null ? "-" : (h.funding_rate * 100).toFixed(4)}</td>
                  <td>{num(h.fut_small_net_pct)}</td>
                  <td>{num(h.fut_large_net_pct)}</td>
                  <td>{h.fut_n_large ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="adm-card">
        <h3>ประวัติการรัน (30 ครั้งล่าสุด)</h3>
        {d.runs.length === 0 ? (
          <p className="shop-sub">ยังไม่มีรอบอัตโนมัติ</p>
        ) : (
          <table className="adm-table">
            <thead>
              <tr><th>เวลา</th><th>งาน</th><th>ผล</th><th>ข้อความ</th></tr>
            </thead>
            <tbody>
              {d.runs.map((r, i) => (
                <tr key={i}>
                  <td>{bkkDateTime(r.start_time)}</td>
                  <td>{r.jobname}</td>
                  <td>{r.status}</td>
                  <td>{r.message ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="adm-card">
        <h3>Error 48 ชม.</h3>
        {d.errors.length === 0 ? (
          <p className="shop-sub">ไม่มี error</p>
        ) : (
          <table className="adm-table">
            <thead>
              <tr><th>เวลา</th><th>เหรียญ</th><th>ประเภท</th><th>HTTP</th><th>ข้อความ</th></tr>
            </thead>
            <tbody>
              {d.errors.map((e, i) => (
                <tr key={i}>
                  <td>{bkkDateTime(e.at)}</td>
                  <td>{e.coin ?? ""}</td>
                  <td>{e.kind ?? ""}</td>
                  <td>{e.status ?? "-"}</td>
                  <td>{e.message ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
