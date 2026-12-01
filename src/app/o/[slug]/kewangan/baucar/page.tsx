import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { getSubscription, canWrite } from "@/lib/subscription";
import { VCAT_LABEL, VSTATUS as ST, rm2, tarikhPendek } from "@/lib/finance";

const TABS = [["menunggu", "Menunggu kelulusan"], ["diluluskan", "Belum dibayar"], ["dibayar", "Dibayar"], ["semua", "Semua"]] as const;

export default async function SenaraiBaucar({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const sp = await searchParams; const m = msg(sp);
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.viewLedger(roles)) notFound();
  const active = canWrite((await getSubscription(supabase, org.id)).state);
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "menunggu";
  let q = supabase.from("payment_vouchers").select("id, voucher_no, voucher_date, payee, category, amount, status, tier").eq("organization_id", org.id);
  if (tab !== "semua") q = q.eq("status", tab);
  const [{ data }, { data: counts }] = await Promise.all([
    q.order("voucher_date", { ascending: false }).order("voucher_no", { ascending: false }).limit(200),
    supabase.from("payment_vouchers").select("status").eq("organization_id", org.id).in("status", ["menunggu", "diluluskan"]),
  ]);
  const n = (s: string) => (counts ?? []).filter((c) => c.status === s).length;
  const rows = data ?? [];
  return (
    <>
      <Link href={`/o/${slug}/kewangan`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Kewangan</Link>
      <div className="flex flex-wrap items-end justify-between gap-3" style={{ marginTop: 8 }}>
        <div><h1 className="page">Baucar bayaran</h1><p className="sub" style={{ marginBottom: 0 }}>BR-KMS 007 · kelulusan ikut had kuasa (8.1.1)</p></div>
        {can.recordFinance(roles) && active && <Link className="btn btn-pri" href={`/o/${slug}/kewangan/baucar/baru`}>+ Sediakan baucar</Link>}
      </div>
      <Flash {...m} />
      <nav className="pillnav mt-5" style={{ display: "flex", flexWrap: "wrap" }} aria-label="Status baucar">
        {TABS.map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={tab === k ? "on" : ""}>{l}{(k === "menunggu" || k === "diluluskan") && n(k) > 0 ? ` (${n(k)})` : ""}</Link>)}
      </nav>
      <section className="card mt-3">
        {rows.length === 0 ? <p className="text-sm" style={{ color: "var(--mute)" }}>Tiada baucar.</p> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>No.</th><th>Tarikh</th><th>Penerima</th><th>Kategori</th><th style={{ textAlign: "right" }}>Amaun</th><th>Status</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} style={["ditolak", "dibatalkan"].includes(r.status) ? { opacity: .55 } : undefined}>
                <td><Link href={`/o/${slug}/kewangan/baucar/${r.id}`} className="font-bold" style={{ color: "var(--pri)" }}>{r.voucher_no}</Link></td>
                <td>{tarikhPendek(r.voucher_date)}</td><td>{r.payee}</td><td>{VCAT_LABEL[r.category]}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{rm2(r.amount)}</td>
                <td><span className={ST[r.status][1]}>{ST[r.status][0]}</span></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
