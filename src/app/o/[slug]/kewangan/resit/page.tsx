import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { getSubscription, canWrite } from "@/lib/subscription";
import { CATEGORY_LABEL, METHOD_LABEL, rm2, tarikhPendek, todayMY, isBankInOverdue } from "@/lib/finance";

const ST: Record<string, [string, string]> = { sah: ["Belum dibankkan", "badge badge-m"], dibankkan: ["Dalam bank", "badge"], dibatalkan: ["Dibatalkan", "badge badge-n"] };

export default async function SenaraiResit({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const sp = await searchParams; const m = msg(sp);
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.viewLedger(roles)) notFound();
  const active = canWrite((await getSubscription(supabase, org.id)).state);
  const month = /^\d{4}-\d{2}$/.test(sp.bulan ?? "") ? sp.bulan! : todayMY().slice(0, 7);
  const [y, mo] = month.split("-").map(Number);
  const to = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  const { data } = await supabase.from("receipts").select("id, receipt_no, receipt_date, received_from, category, amount, method, status")
    .eq("organization_id", org.id).gte("receipt_date", `${month}-01`).lte("receipt_date", to).order("receipt_no", { ascending: false });
  const rows = data ?? [];
  const sum = rows.filter((r) => r.status !== "dibatalkan").reduce((a, r) => a + Number(r.amount), 0);
  const prev = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7), next = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  const label = new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("ms-MY", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <>
      <Link href={`/o/${slug}/kewangan`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Kewangan</Link>
      <div className="flex flex-wrap items-end justify-between gap-3" style={{ marginTop: 8 }}>
        <div><h1 className="page">Resit rasmi</h1><p className="sub" style={{ marginBottom: 0 }}>BR-KMS 005 · awalan {org.receipt_prefix}</p></div>
        {can.recordFinance(roles) && active && <Link className="btn btn-pri" href={`/o/${slug}/kewangan/resit/baru`}>+ Keluarkan resit</Link>}
      </div>
      <Flash {...m} />
      <section className="card mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Link className="btn btn-sm" href={`?bulan=${prev}`} aria-label="Bulan sebelum">‹</Link>
            <b style={{ minWidth: 140, textAlign: "center" }}>{label}</b>
            <Link className="btn btn-sm" href={`?bulan=${next}`} aria-label="Bulan berikut">›</Link>
          </div>
          <div className="text-sm">{rows.filter((r) => r.status !== "dibatalkan").length} resit · <b>{rm2(sum)}</b></div>
        </div>
        {rows.length === 0 ? <p className="text-sm" style={{ color: "var(--mute)" }}>Tiada resit pada bulan ini.</p> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>No.</th><th>Tarikh</th><th>Daripada</th><th>Kategori</th><th style={{ textAlign: "right" }}>Amaun</th><th>Status</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} style={r.status === "dibatalkan" ? { opacity: .55 } : undefined}>
                <td><Link href={`/o/${slug}/kewangan/resit/${r.id}`} className="font-bold" style={{ color: "var(--pri)" }}>{r.receipt_no}</Link></td>
                <td>{tarikhPendek(r.receipt_date)}</td><td>{r.received_from}</td>
                <td>{CATEGORY_LABEL[r.category]}<br /><small style={{ color: "var(--mute)" }}>{METHOD_LABEL[r.method]}</small></td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{rm2(r.amount)}</td>
                <td><span className={ST[r.status][1]}>{ST[r.status][0]}</span>
                  {isBankInOverdue({ status: r.status === "sah" ? "direkod" : r.status, total: r.amount, collection_date: r.receipt_date }) && <span className="badge" style={{ background: "var(--redbg)", color: "var(--red)", marginLeft: 6 }}>Lewat bank-in</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
