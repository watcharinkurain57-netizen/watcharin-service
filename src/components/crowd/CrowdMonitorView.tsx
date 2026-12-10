import type { ReactNode } from "react";

/** ตารางสถานะระบบเก็บข้อมูล crowd — ข้อมูลจาก public.crowd_monitor() (0035/0036) */
type Run = { jobname: string; status: string; start_time: string; end_time: string | null; message: string | null };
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
export type Monitor = { generated_at: string; pending: number; runs: Run[]; errors: Err[]; freshness: Fresh[]; hourly: Hour[] };

const tz = "Asia/Bangkok";
const fmtTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("th-TH", { timeZone: tz, dateStyle: "short", timeStyle: "short" }) : "-";
const num = (v: number | null | undefined, d = 1) => (v == null ? "-" : v.toFixed(d));


export function CrowdMonitorView({ m, error }: { m: Monitor | null; error: string | null }) {
  const lastFire = m?.runs.find((r) => r.jobname === "crowd-fire");
  const lastWrite = m?.freshness.reduce<string | null>((a, f) => (!a || f.last_write > a ? f.last_write : a), null);
  const staleMin = m && lastWrite ? Math.round((new Date(m.generated_at).getTime() - new Date(lastWrite).getTime()) / 60000) : null;
  const healthy = !!m && staleMin != null && staleMin < 80 && m.errors.length === 0;

  return (
    <>
      {error || !m ? (
        <p role="alert" className="mt-8 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-[0.9rem] text-red-300">
          อ่านข้อมูลไม่ได้: {error ?? "ไม่มีข้อมูล"}
        </p>
      ) : (
        <>
          <section className="mt-8 grid gap-3 sm:grid-cols-4">
            <Stat label="สถานะ" value={healthy ? "ปกติ" : "ต้องตรวจ"} tone={healthy ? "ok" : "bad"} />
            <Stat label="เขียนข้อมูลล่าสุด" value={staleMin == null ? "-" : `${staleMin} นาทีที่แล้ว`} tone={staleMin != null && staleMin < 80 ? "ok" : "bad"} />
            <Stat label="รอบดึงล่าสุด" value={lastFire ? `${fmtTime(lastFire.start_time)} · ${lastFire.status}` : "-"} />
            <Stat label="error 48 ชม." value={String(m.errors.length)} tone={m.errors.length ? "bad" : "ok"} />
          </section>

          <Section title="ความสดของข้อมูลแต่ละเหรียญ">
            <Table
              head={["เหรียญ", "ข้อมูลล่าสุดของชั่วโมง", "เขียนล่าสุด", "แถวที่เขียนใน 24 ชม."]}
              rows={m.freshness.map((f) => [f.coin, fmtTime(f.last_ts), fmtTime(f.last_write), String(f.writes_24h)])}
            />
          </Section>

          <Section title="ข้อมูลรายชั่วโมง (48 ชม.)">
            <p className="mb-3 text-[0.82rem] text-ink-muted">
              ช่องว่าง = รายย่อย Long% ลบ รายใหญ่ Long% (บวก = รายย่อยมองขึ้นมากกว่า) · ไม้ใหญ่ = แรงซื้อสุทธิ % ของไม้ ≥ $100k
              (n = จำนวนไม้ใหญ่ในตัวอย่าง ยิ่งน้อยยิ่งเชื่อได้น้อย)
            </p>
            <Table
              head={["เวลา", "เหรียญ", "ราคา", "รายย่อย L%", "รายใหญ่ L%", "ช่องว่าง BN", "ช่องว่าง Gate", "Funding %", "ไม้เล็ก", "ไม้ใหญ่", "n"]}
              rows={m.hourly.map((h) => [
                fmtTime(h.ts),
                h.coin,
                num(h.price, 2),
                num(h.bn_retail_long_pct),
                num(h.bn_top_position_long_pct),
                num(h.bn_gap_pts),
                num(h.gate_gap_pts),
                h.funding_rate == null ? "-" : (h.funding_rate * 100).toFixed(4),
                num(h.fut_small_net_pct),
                num(h.fut_large_net_pct),
                h.fut_n_large == null ? "-" : String(h.fut_n_large),
              ])}
            />
          </Section>

          <Section title="ประวัติการรันของตัวตั้งเวลา (30 ครั้งล่าสุด)">
            <Table
              head={["เวลา", "งาน", "ผล", "ข้อความ"]}
              rows={m.runs.map((r) => [fmtTime(r.start_time), r.jobname, r.status, r.message ?? ""])}
            />
          </Section>

          <Section title="Error 48 ชม.">
            {m.errors.length === 0 ? (
              <p className="text-[0.9rem] text-ink-muted">ไม่มี error</p>
            ) : (
              <Table
                head={["เวลา", "เหรียญ", "ประเภท", "HTTP", "ข้อความ"]}
                rows={m.errors.map((e) => [fmtTime(e.at), e.coin ?? "", e.kind ?? "", e.status == null ? "-" : String(e.status), e.message ?? ""])}
              />
            )}
          </Section>

          <p className="mt-8 text-[0.8rem] text-ink-muted">
            คิวที่รอประมวลผล: {m.pending} · สร้างหน้าเมื่อ {fmtTime(m.generated_at)}
          </p>
        </>
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "bad" }) {
  const color = tone === "ok" ? "text-emerald-400" : tone === "bad" ? "text-red-400" : "text-ink";
  return (
    <div className="rounded-2xl border border-line bg-surface-raised p-4">
      <p className="text-[0.8rem] text-ink-muted">{label}</p>
      <p className={`mt-1 text-[1.05rem] font-bold ${color}`}>{value}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line">
      <table className="w-full text-left text-[0.84rem]">
        <thead className="bg-surface-overlay text-ink-muted">
          <tr>
            {head.map((h) => (
              <th key={h} className="whitespace-nowrap px-3 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              {r.map((c, j) => (
                <td key={j} className="whitespace-nowrap px-3 py-1.5 tabular-nums">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
