import Link from "next/link";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { getSubscription, canWrite } from "@/lib/subscription";
import { KIND_LABEL, rm2, tarikhPendek, isBankInOverdue, todayMY } from "@/lib/finance";

const ST: Record<string, [string, string]> = { direkod: ["Belum dibankkan", "badge badge-m"], dibankkan: ["Dibankkan", "badge"], dibatalkan: ["Dibatalkan", "badge badge-n"] };

export default async function SenaraiKutipan({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const sp = await searchParams; const m = msg(sp);
  const { supabase, org, roles } = await getOrgContext(slug);
  const active = canWrite((await getSubscription(supabase, org.id)).state);
  const month = /^\d{4}-\d{2}$/.test(sp.bulan ?? "") ? sp.bulan! : todayMY().slice(0, 7);
  const [y, mo] = month.split("-").map(Number);
  const from = `${month}-01`, to = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  const { data } = await supabase.from("collections")
    .select("id, collection_no, collection_date, kind, source_label, total, status")
    .eq("organization_id", org.id).gte("collection_date", from).lte("collection_date", to)
    .order("collection_date", { ascending: false }).order("collection_no", { ascending: false });
  const rows = data ?? [];
  const live = rows.filter((r) => r.status !== "dibatalkan");
  const sum = live.reduce((a, r) => a + Number(r.total), 0);
  const prev = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7), next = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  const label = new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("ms-MY", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <>
      <Link href={`/o/${slug}/kewangan`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Kewangan</Link>
      <div className="flex flex-wrap items-end justify-between gap-3" style={{ marginTop: 8 }}>
        <div><h1 className="page">Kutipan</h1><p className="sub" style={{ marginBottom: 0 }}>Penyata Kutipan Tabung (BR-KMS 003)</p></div>
        {can.recordFinance(roles) && active && <Link className="btn btn-pri" href={`/o/${slug}/kewangan/kutipan/baru`}>+ Rekod kutipan</Link>}
      </div>
      <Flash {...m} />
      {!active && <div className="alert alert-err mt-4" role="status">Langganan masjid ini telah tamat. Rekod boleh dilihat dan dicetak, tetapi rekod kewangan baharu hanya boleh dibuat selepas langganan disambung.{can.manageBilling(roles) && <> <Link href={`/o/${slug}/langganan`} style={{ fontWeight: 700, color: "inherit" }}>Sambung langganan →</Link></>}</div>}
      <section className="card mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Link className="btn btn-sm" href={`?bulan=${prev}`} aria-label="Bulan sebelum">‹</Link>
            <b style={{ minWidth: 140, textAlign: "center" }}>{label}</b>
            <Link className="btn btn-sm" href={`?bulan=${next}`} aria-label="Bulan berikut">›</Link>
          </div>
          <div className="text-sm">{live.length} kutipan · <b>{rm2(sum)}</b></div>
        </div>
        {rows.length === 0 ? <p className="text-sm" style={{ color: "var(--mute)" }}>Tiada kutipan pada bulan ini.</p> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Tarikh</th><th>No.</th><th>Jenis</th><th style={{ textAlign: "right" }}>Jumlah</th><th>Status</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} style={r.status === "dibatalkan" ? { opacity: .55 } : undefined}>
                <td>{tarikhPendek(r.collection_date)}</td>
                <td><Link href={`/o/${slug}/kewangan/kutipan/${r.id}`} className="font-bold" style={{ color: "var(--pri)" }}>{r.collection_no}</Link></td>
                <td>{KIND_LABEL[r.kind]}{r.source_label && <><br /><small style={{ color: "var(--mute)" }}>{r.source_label}</small></>}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{rm2(r.total)}</td>
                <td><span className={ST[r.status][1]}>{ST[r.status][0]}</span>{isBankInOverdue(r) && <span className="badge" style={{ background: "var(--redbg)", color: "var(--red)", marginLeft: 6 }}>Lewat bank-in</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
