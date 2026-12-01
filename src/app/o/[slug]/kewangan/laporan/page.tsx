import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org";
import { can } from "@/lib/roles";
import { rm2, todayMY, HT2, HP2, HT9, HP9, BULAN } from "@/lib/finance";
import { PrintButton } from "../../langganan/invois/[id]/PrintButton";

type Tot = { month: string; side: "T" | "P"; br002: string | null; br019: string | null; amount: number };
type Bal = { key: string; name: string; type: string; balance: number };
type Mv = { entry_date: string; cash_delta: number; bank_delta: number };

const n = (x: number) => (x ? rm2(x).replace("RM", "") : "–");

export default async function Laporan({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const sp = await searchParams;
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.viewLedger(roles)) notFound();
  const jenis = sp.jenis === "019" ? "019" : "018";
  const thisYear = Number(todayMY().slice(0, 4));
  const Y = /^\d{4}$/.test(sp.tahun ?? "") ? Number(sp.tahun) : (jenis === "019" && Number(todayMY().slice(5, 7)) <= 6 ? thisYear - 1 : thisYear);
  const six = jenis === "018" && sp.tempoh !== "12";
  const nMonths = jenis === "018" ? (six ? 6 : 12) : 12;
  const from = `${Y}-01-01`, to = `${Y}-${String(nMonths).padStart(2, "0")}-${nMonths === 6 ? "30" : "31"}`;

  const [{ data: tots }, { data: prevTots }, { data: open }, { data: close }, { data: moves }] = await Promise.all([
    supabase.rpc("report_totals", { p_org: org.id, p_from: from, p_to: to }),
    supabase.rpc("report_totals", { p_org: org.id, p_from: `${Y - 1}-01-01`, p_to: `${Y - 1}-12-31` }),
    supabase.rpc("account_balances", { p_org: org.id, p_to: `${Y - 1}-12-31` }),
    supabase.rpc("account_balances", { p_org: org.id, p_to: to }),
    supabase.rpc("cash_book", { p_org: org.id, p_from: from, p_to: to }),
  ]);
  const T = (tots ?? []) as Tot[], TP = (prevTots ?? []) as Tot[];
  const money = (b: Bal[]) => b.filter((x) => x.key === "tunai" || x.key === "panjar" || x.key.startsWith("bank_")).reduce((a, x) => a + Number(x.balance), 0);
  const openBal = money((open ?? []) as Bal[]), closeBal = money((close ?? []) as Bal[]);
  const sum = (rows: Tot[], f: (t: Tot) => boolean) => rows.filter(f).reduce((a, t) => a + Number(t.amount), 0);
  const mi = (t: Tot) => Number(t.month.slice(5, 7)) - 1;
  const months = BULAN.slice(0, nMonths);
  // Baki bulanan daripada pergerakan sebenar tunai/bank
  const mv = (moves ?? []) as Mv[];
  let run = openBal;
  const bk = months.map((_, i) => { const a = run; const d = mv.filter((x) => Number(x.entry_date.slice(5, 7)) - 1 === i).reduce((s, x) => s + Number(x.cash_delta) + Number(x.bank_delta), 0); run += d; return { a, b: run }; });

  const sig = (items: [string, string][]) => (
    <div className="kt-sign" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
      {items.map(([a, b], i) => <div key={i}><div className="kt-line" /><small style={{ color: "var(--ink)", fontWeight: 700 }}>{a}</small><small>{b}</small></div>)}
    </div>);

  const tab = (j: string, l: string) => <Link className={jenis === j ? "on" : ""} href={`?jenis=${j}&tahun=${Y}`}>{l}</Link>;
  return (
    <>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/o/${slug}/kewangan`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Kewangan</Link>
        <PrintButton />
      </div>
      <nav className="pillnav no-print mt-3" style={{ display: "flex", flexWrap: "wrap" }}>{tab("018", "BR-KMS 018 Laporan Bulanan / Berkala")}{tab("019", "BR-KMS 019 Penyata Tahunan")}<Link href={`/o/${slug}/kewangan/penyata-bank`}>BR-KMS 020 Penyesuaian Bank</Link></nav>
      <form className="no-print flex flex-wrap gap-3 items-end mt-3" method="get">
        <input type="hidden" name="jenis" value={jenis} />
        <label className="field" style={{ margin: 0 }}>Tahun<select className="input" name="tahun" defaultValue={Y}>{[thisYear, thisYear - 1, thisYear - 2].map((y) => <option key={y}>{y}</option>)}</select></label>
        {jenis === "018" && <label className="field" style={{ margin: 0 }}>Tempoh<select className="input" name="tempoh" defaultValue={six ? "6" : "12"}><option value="6">Berkala: Januari – Jun</option><option value="12">Bulanan: Januari – Disember</option></select></label>}
        <button className="btn btn-sm" type="submit">Papar</button>
      </form>

      {jenis === "018" ? (
        <article className="inv mt-4" style={{ maxWidth: 1200 }}>
          <div className="flex justify-between" style={{ fontSize: 12, color: "var(--mute)" }}><span /><b>BR-KMS 018</b></div>
          <h1 style={{ textAlign: "center", fontSize: 22, margin: "6px 0 2px" }}>Laporan Kewangan {six ? "Berkala Januari – Jun" : "Bulanan"} {Y}</h1>
          <p style={{ textAlign: "center", margin: "0 0 14px" }}>MASJID/SURAU : {org.name.toUpperCase()}</p>
          <div className="overflow-x-auto"><table className="bt rpt">
            <thead><tr><th>Perkara</th>{months.map((b) => <th key={b}>{b.slice(0, 3).toUpperCase()}</th>)}<th>JUMLAH</th></tr></thead>
            <tbody>
              <tr className="bt-sub"><td colSpan={nMonths + 2}>TERIMAAN</td></tr>
              {HT2.map(([k, l]) => <tr key={k}><td>{l}</td>{months.map((_, i) => <td key={i}>{n(sum(T, (t) => t.side === "T" && t.br002 === k && mi(t) === i))}</td>)}<td><b>{n(sum(T, (t) => t.side === "T" && t.br002 === k))}</b></td></tr>)}
              <tr className="tot"><td>JUMLAH</td>{months.map((_, i) => <td key={i}>{n(sum(T, (t) => t.side === "T" && mi(t) === i))}</td>)}<td>{n(sum(T, (t) => t.side === "T"))}</td></tr>
              <tr className="bt-sub"><td colSpan={nMonths + 2}>PERBELANJAAN</td></tr>
              {HP2.map(([k, l]) => <tr key={k}><td>{l}</td>{months.map((_, i) => <td key={i}>{n(sum(T, (t) => t.side === "P" && t.br002 === k && mi(t) === i))}</td>)}<td><b>{n(sum(T, (t) => t.side === "P" && t.br002 === k))}</b></td></tr>)}
              <tr className="tot"><td>JUMLAH</td>{months.map((_, i) => <td key={i}>{n(sum(T, (t) => t.side === "P" && mi(t) === i))}</td>)}<td>{n(sum(T, (t) => t.side === "P"))}</td></tr>
              <tr className="tot"><td>Lebih / (Kurang)</td>{months.map((_, i) => <td key={i}>{n(sum(T, (t) => t.side === "T" && mi(t) === i) - sum(T, (t) => t.side === "P" && mi(t) === i))}</td>)}<td>{n(sum(T, (t) => t.side === "T") - sum(T, (t) => t.side === "P"))}</td></tr>
              <tr className="bt-sub"><td colSpan={nMonths + 2}>BAKI TUNAI DAN BANK</td></tr>
              <tr><td>Baki awal bulan</td>{bk.map((x, i) => <td key={i}>{n(x.a)}</td>)}<td></td></tr>
              <tr className="tot"><td>Baki akhir bulan</td>{bk.map((x, i) => <td key={i}>{n(x.b)}</td>)}<td></td></tr>
            </tbody>
          </table></div>
          {sig([["Disediakan oleh", "Bendahari"], ["Disemak oleh", "Pemeriksa Kira-kira 1"], ["Disemak oleh", "Pemeriksa Kira-kira 2"], ["Disahkan oleh", "Nazir / Pengerusi"]])}
          <p className="inv-foot">{six ? `Laporan Kewangan Berkala Januari – Jun disemak Pemeriksa Kira-kira, disahkan Mesyuarat Jawatankuasa dan dihantar ke pejabat agama sebelum 31 Ogos ${Y} (9.2.2, 9.3.1).` : "Jumlah kutipan dan perbelanjaan bulanan dipamer di papan kenyataan masjid untuk ahli kariah (9.2.1(c))."} Baki awal/akhir termasuk pemindahan antara tunai dan bank serta baki awal yang dimasukkan dalam IMARIX.</p>
        </article>
      ) : (
        <article className="inv mt-4" style={{ maxWidth: 900 }}>
          <div className="flex justify-between" style={{ fontSize: 12, color: "var(--mute)" }}><span /><b>BR-KMS 019</b></div>
          <h1 style={{ textAlign: "center", fontSize: 22, margin: "6px 0 2px" }}>Penyata Kewangan Tahunan</h1>
          <p style={{ textAlign: "center", margin: 0 }}>{org.name.toUpperCase()}</p>
          <p style={{ textAlign: "center", margin: "0 0 14px" }}>Bagi tahun berakhir 31 Disember {Y}</p>
          <table className="bt rpt" style={{ minWidth: 0 }}>
            <thead><tr><th style={{ textAlign: "left" }}>Perkara</th><th>Nota</th><th>{Y} (RM)</th><th>{Y - 1} (RM)</th></tr></thead>
            <tbody>
              <tr><td><b>Baki awal 1 Januari</b></td><td></td><td>{n(openBal)}</td><td></td></tr>
              <tr className="bt-sub"><td colSpan={4}>TERIMAAN</td></tr>
              {HT9.map(([k, l, nota]) => <tr key={k}><td>{l}</td><td style={{ textAlign: "center" }}>{nota}</td><td>{n(sum(T, (t) => t.side === "T" && t.br019 === k))}</td><td>{n(sum(TP, (t) => t.side === "T" && t.br019 === k))}</td></tr>)}
              <tr className="tot"><td>Jumlah terimaan</td><td></td><td>{n(sum(T, (t) => t.side === "T"))}</td><td>{n(sum(TP, (t) => t.side === "T"))}</td></tr>
              <tr className="bt-sub"><td colSpan={4}>PERBELANJAAN</td></tr>
              {HP9.map(([k, l, nota]) => <tr key={k}><td>{l}</td><td style={{ textAlign: "center" }}>{nota}</td><td>{n(sum(T, (t) => t.side === "P" && t.br019 === k))}</td><td>{n(sum(TP, (t) => t.side === "P" && t.br019 === k))}</td></tr>)}
              <tr className="tot"><td>Jumlah perbelanjaan</td><td></td><td>{n(sum(T, (t) => t.side === "P"))}</td><td>{n(sum(TP, (t) => t.side === "P"))}</td></tr>
              <tr className="tot"><td>Lebihan / (Kurangan) terimaan</td><td></td><td>{n(sum(T, (t) => t.side === "T") - sum(T, (t) => t.side === "P"))}</td><td>{n(sum(TP, (t) => t.side === "T") - sum(TP, (t) => t.side === "P"))}</td></tr>
              <tr className="bt-sub"><td colSpan={4}>BAKI 31 DISEMBER</td></tr>
              {((close ?? []) as Bal[]).filter((b) => b.key === "tunai" || b.key.startsWith("bank_")).map((b) => <tr key={b.key}><td>{b.name}</td><td></td><td>{n(Number(b.balance))}</td><td></td></tr>)}
              <tr className="tot"><td>Jumlah baki tunai dan bank</td><td></td><td>{n(closeBal)}</td><td></td></tr>
              {((close ?? []) as Bal[]).filter((b) => b.type === "liabiliti" && Number(b.balance)).map((b) => <tr key={b.key}><td>Tolak: {b.name}</td><td>9</td><td>({n(Number(b.balance))})</td><td></td></tr>)}
              {((close ?? []) as Bal[]).filter((b) => b.key === "dana_amanah" || (b.type === "hasil" && b.key === "khas")).length > 0 && (
                <tr><td><small>Termasuk dana amanah/khas (dihadkan kegunaan)</small></td><td>5</td><td>{n(Number(((close ?? []) as Bal[]).find((b) => b.key === "dana_amanah")?.balance ?? 0) + sum(T, (t) => t.br019 === "khas" && t.side === "T") - sum(T, (t) => t.br019 === "khas" && t.side === "P"))}</td><td></td></tr>
              )}
            </tbody>
          </table>
          {sig([["Disediakan oleh", "Bendahari"], ["Diperakui oleh", "Pemeriksa Kira-kira / Juruaudit"], ["Disahkan oleh", "Nazir / Pengerusi"]])}
          <p className="inv-foot">Penyata Kewangan Tahunan diperakui dan dihantar ke pejabat agama sebelum 30 Jun {Y + 1}. Lajur {Y - 1} hanya lengkap jika rekod {Y - 1} ada dalam IMARIX (melalui import rekod lama).</p>
        </article>
      )}
    </>
  );
}
