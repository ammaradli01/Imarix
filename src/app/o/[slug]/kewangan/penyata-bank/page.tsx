import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { getSubscription, canWrite } from "@/lib/subscription";
import { rm2, tarikhPendek } from "@/lib/finance";
import { uploadStatement } from "./actions";
import { StatementUpload } from "./StatementUpload";

export default async function PenyataBank({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const m = msg(await searchParams);
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.viewLedger(roles)) notFound();
  const rec = can.recordFinance(roles) && canWrite((await getSubscription(supabase, org.id)).state);
  const [{ data: banks }, { data: stmts }, { data: opening }] = await Promise.all([
    supabase.from("bank_accounts").select("id, bank_name, account_no").eq("organization_id", org.id).order("is_primary", { ascending: false }),
    supabase.from("bank_statements").select("id, period_end, closing_balance, file_name, bank_account_id, bank_statement_lines(count)").eq("organization_id", org.id).order("period_end", { ascending: false }).limit(36),
    supabase.from("journal_entries").select("id").eq("organization_id", org.id).eq("source", "baki_awal").eq("status", "dipos").maybeSingle(),
  ]);
  const label = (id: string) => { const b = (banks ?? []).find((x) => x.id === id); return b ? `${b.bank_name} ****${b.account_no.replace(/\D/g, "").slice(-4)}` : "—"; };

  return (
    <>
      <Link href={`/o/${slug}/kewangan`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Kewangan</Link>
      <h1 className="page" style={{ marginTop: 8 }}>Penyata bank dan penyesuaian</h1>
      <p className="sub">Muat naik penyata bank bulanan (CSV). IMARIX memadankan setiap transaksi dengan rekod anda, mencadangkan kategori untuk yang belum direkod, dan menyediakan Penyata Penyesuaian Bank BR-KMS 020.</p>
      <Flash {...m} />
      {rec && (
        <section className="card mt-4">
          <h2 className="card-title">Muat naik penyata</h2>
          {(banks ?? []).length === 0 ? <p className="text-sm">Tiada akaun bank. <Link href={`/o/${slug}/profil#bank`} style={{ color: "var(--pri)", fontWeight: 700 }}>Tambah akaun bank</Link> dahulu.</p>
            : !opening ? <p className="text-sm">Masukkan <Link href={`/o/${slug}/kewangan/baki-awal`} style={{ color: "var(--pri)", fontWeight: 700 }}>baki awal</Link> dahulu supaya baki lejar boleh dibandingkan dengan penyata.</p>
            : <StatementUpload action={uploadStatement.bind(null, slug, org.id)} banks={(banks ?? []).map((b) => ({ id: b.id, label: label(b.id) }))} />}
          <p className="text-xs mt-3" style={{ color: "var(--mute)" }}>Fail diproses dalam pelayar anda; hanya tarikh, keterangan dan amaun disimpan. Nombor akaun dalam keterangan disembunyikan sebelum dihantar ke AI (jika diaktifkan).</p>
        </section>
      )}
      <section className="card mt-4">
        <h2 className="card-title">Penyata dimuat naik</h2>
        {(stmts ?? []).length === 0 ? <p className="text-sm" style={{ color: "var(--mute)" }}>Belum ada.</p> : (
          <table className="t"><thead><tr><th>Hingga</th><th>Akaun</th><th style={{ textAlign: "right" }}>Baki akhir</th><th>Baris</th><th></th></tr></thead>
            <tbody>{(stmts ?? []).map((s) => (
              <tr key={s.id}><td>{tarikhPendek(s.period_end)}</td><td>{label(s.bank_account_id)}</td><td style={{ textAlign: "right" }}>{rm2(s.closing_balance)}</td>
                <td>{(s.bank_statement_lines as unknown as { count: number }[])?.[0]?.count ?? 0}</td>
                <td><Link href={`/o/${slug}/kewangan/penyata-bank/${s.id}`} style={{ color: "var(--pri)", fontWeight: 700 }}>Penyesuaian →</Link></td></tr>))}</tbody></table>
        )}
      </section>
    </>
  );
}
