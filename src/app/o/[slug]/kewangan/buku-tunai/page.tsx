import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org";
import { can } from "@/lib/roles";
import { rm2, tarikhPendek, todayMY } from "@/lib/finance";
import { PrintButton } from "../../langganan/invois/[id]/PrintButton";

type Row = { entry_id: string; entry_no: string; entry_date: string; description: string; source: string; source_id: string | null; status: string; cash_delta: number; bank_delta: number; counter_name: string | null; br002: string | null };
const SRC: Record<string, string> = { kutipan: "kutipan", resit: "resit", baucar: "baucar", bank_in: "", baki_awal: "", import: "", pembalikan: "" };

export default async function BukuTunai({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const sp = await searchParams;
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.viewLedger(roles)) notFound();
  const month = /^\d{4}-\d{2}$/.test(sp.bulan ?? "") ? sp.bulan! : todayMY().slice(0, 7);
  const [y, mo] = month.split("-").map(Number);
  const from = `${month}-01`, to = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  const before = new Date(Date.UTC(y, mo - 1, 0)).toISOString().slice(0, 10);
  const [{ data: rows }, { data: openBal }] = await Promise.all([
    supabase.rpc("cash_book", { p_org: org.id, p_from: from, p_to: to }),
    supabase.rpc("account_balances", { p_org: org.id, p_to: before }),
  ]);
  const ob = (openBal ?? []) as { key: string; balance: number }[];
  let cash = Number(ob.find((b) => b.key === "tunai")?.balance ?? 0);
  let bank = ob.filter((b) => b.key.startsWith("bank_")).reduce((a, b) => a + Number(b.balance), 0);
  const openCash = cash, openBank = bank;
  const list = ((rows ?? []) as Row[]).map((r) => { cash += Number(r.cash_delta); bank += Number(r.bank_delta); return { ...r, cash, bank }; });
  const tin = (k: "cash_delta" | "bank_delta") => list.filter((r) => r.source !== "baki_awal").reduce((a, r) => a + Math.max(0, Number(r[k])), 0);
  const tout = (k: "cash_delta" | "bank_delta") => list.filter((r) => r.source !== "baki_awal").reduce((a, r) => a + Math.max(0, -Number(r[k])), 0);
  const prev = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7), next = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  const label = new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("ms-MY", { month: "long", year: "numeric", timeZone: "UTC" });
  const cell = (n: number) => (n ? rm2(n).replace("RM", "") : "");
  const link = (r: Row) => SRC[r.source] && r.source_id ? `/o/${slug}/kewangan/${SRC[r.source]}/${r.source_id}` : null;

  return (
    <>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/o/${slug}/kewangan`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Kewangan</Link>
        <div className="flex items-center gap-2">
          <Link className="btn btn-sm" href={`?bulan=${prev}`} aria-label="Bulan sebelum">‹</Link><b style={{ minWidth: 130, textAlign: "center" }}>{label}</b>
          <Link className="btn btn-sm" href={`?bulan=${next}`} aria-label="Bulan berikut">›</Link><PrintButton />
        </div>
      </div>
      <article className="inv mt-4" style={{ maxWidth: 1100 }}>
        <div className="flex justify-between gap-3 flex-wrap" style={{ fontSize: 12, color: "var(--mute)" }}><span>{org.name}</span><b>BR-KMS 002</b></div>
        <h1 style={{ textAlign: "center", fontSize: 24, margin: "8px 0 2px" }}>Buku Tunai</h1>
        <p style={{ textAlign: "center", margin: "0 0 16px" }}>{label}</p>
        <div className="overflow-x-auto"><table className="bt">
          <thead>
            <tr><th rowSpan={2}>Tarikh</th><th rowSpan={2}>Rujukan</th><th rowSpan={2}>Butiran</th><th colSpan={2}>Terimaan</th><th colSpan={2}>Bayaran</th><th colSpan={2}>Baki</th></tr>
            <tr><th>Tunai</th><th>Bank</th><th>Tunai</th><th>Bank</th><th>Tunai</th><th>Bank</th></tr>
          </thead>
          <tbody>
            <tr className="bt-sub"><td>{tarikhPendek(from)}</td><td></td><td>Baki dibawa ke hadapan</td><td></td><td></td><td></td><td></td><td>{cell(openCash)}</td><td>{cell(openBank)}</td></tr>
            {list.map((r) => { const h = link(r); return (
              <tr key={r.entry_id} className={r.status === "dibalikkan" || r.source === "pembalikan" ? "bt-rev" : ""}>
                <td>{tarikhPendek(r.entry_date)}</td>
                <td>{h ? <Link href={h} style={{ color: "var(--pri)" }}>{r.entry_no}</Link> : r.entry_no}</td>
                <td>{r.description}{r.counter_name && <small>{r.counter_name}</small>}</td>
                <td>{cell(Math.max(0, r.cash_delta))}</td><td>{cell(Math.max(0, r.bank_delta))}</td>
                <td>{cell(Math.max(0, -r.cash_delta))}</td><td>{cell(Math.max(0, -r.bank_delta))}</td>
                <td>{cell(r.cash)}</td><td>{cell(r.bank)}</td>
              </tr>); })}
            <tr className="bt-sub"><td></td><td></td><td>Jumlah bulan ini</td><td>{cell(tin("cash_delta"))}</td><td>{cell(tin("bank_delta"))}</td><td>{cell(tout("cash_delta"))}</td><td>{cell(tout("bank_delta"))}</td><td></td><td></td></tr>
            <tr className="bt-sub"><td>{tarikhPendek(to)}</td><td></td><td>Baki dihantar ke hadapan</td><td></td><td></td><td></td><td></td><td>{cell(cash)}</td><td>{cell(bank)}</td></tr>
          </tbody>
        </table></div>
        {list.length === 0 && <p className="text-sm mt-3" style={{ color: "var(--mute)" }}>Tiada transaksi pada bulan ini.</p>}
        <p className="inv-foot">Dijana daripada lejar IMARIX. Pemindahan tunai ke bank (bank-in) muncul sebagai bayaran tunai dan terimaan bank. Baris berlorek ialah rekod dibatalkan dan pembalikannya.</p>
      </article>
    </>
  );
}
