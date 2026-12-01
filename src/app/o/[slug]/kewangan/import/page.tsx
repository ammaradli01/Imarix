import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { getSubscription, canWrite } from "@/lib/subscription";
import { RECEIPT_CATEGORIES, VOUCHER_CATEGORIES } from "@/lib/finance";
import { importRows } from "./actions";
import { ImportForm } from "./ImportForm";

export default async function Import({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const m = msg(await searchParams);
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.recordFinance(roles)) notFound();
  if (!canWrite((await getSubscription(supabase, org.id)).state)) redirect(`/o/${slug}/kewangan`);
  const [{ data: opening }, { data: banks }] = await Promise.all([
    supabase.from("journal_entries").select("entry_date").eq("organization_id", org.id).eq("source", "baki_awal").eq("status", "dipos").maybeSingle(),
    supabase.from("bank_accounts").select("id, bank_name, account_no").eq("organization_id", org.id).order("is_primary", { ascending: false }),
  ]);
  const tpl = "data:text/csv;charset=utf-8," + encodeURIComponent(
    "tarikh,rujukan,butiran,kategori,arah,amaun,akaun\n" +
    "05/01/2026,KT-01,Kutipan tabung Jumaat,jumaat,masuk,1250.50,tunai\n" +
    "07/01/2026,R-0012,Derma pembangunan Encik Ali,khas,masuk,500,bank\n" +
    "10/01/2026,PV-003,Bil elektrik Disember,utiliti,keluar,320.40,bank\n");
  return (
    <>
      <Link href={`/o/${slug}/kewangan`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Kewangan</Link>
      <h1 className="page" style={{ marginTop: 8 }}>Import rekod lama</h1>
      <p className="sub">Pindahkan transaksi daripada buku tunai atau Excel lama supaya laporan tahun ini lengkap.</p>
      <Flash {...m} />
      {!opening ? (
        <section className="card mt-4"><p className="text-sm">Langkah 1: masukkan <Link href={`/o/${slug}/kewangan/baki-awal`} style={{ color: "var(--pri)", fontWeight: 700 }}>baki awal</Link> (cth. baki 1 Januari). Kemudian import transaksi selepas tarikh itu.</p></section>
      ) : (<>
        <section className="card mt-4">
          <h2 className="card-title">Cara</h2>
          <ol className="text-sm" style={{ margin: "0 0 0 18px", lineHeight: 1.8 }}>
            <li><a href={tpl} download="imarix-templat-import.csv" style={{ color: "var(--pri)", fontWeight: 700 }}>Muat turun templat CSV</a> dan buka dalam Excel.</li>
            <li>Salin transaksi anda: satu baris satu transaksi. Tarikh mesti pada atau selepas baki awal.</li>
            <li>Simpan sebagai CSV, muat naik di bawah, semak pratonton, kemudian tekan Import.</li>
          </ol>
          <details className="mt-3"><summary className="text-sm font-bold cursor-pointer">Senarai kod kategori</summary>
            <div className="grid sm:grid-cols-2 gap-4 mt-2 text-sm">
              <div><b>arah = masuk</b><br />jumaat: Kutipan tabung Jumaat/harian<br />{RECEIPT_CATEGORIES.map((c) => <span key={c.key}>{c.key}: {c.label}<br /></span>)}</div>
              <div><b>arah = keluar</b><br />{VOUCHER_CATEGORIES.map((c) => <span key={c.key}>{c.key}: {c.label}<br /></span>)}</div>
            </div></details>
          <p className="text-xs mt-3" style={{ color: "var(--mute)" }}>akaun: &quot;tunai&quot; atau &quot;bank&quot;. Maksimum 2,000 baris setiap kali.</p>
        </section>
        <section className="card mt-4">
          <ImportForm action={importRows.bind(null, slug, org.id)} minDate={opening.entry_date}
            banks={(banks ?? []).map((b) => ({ id: b.id, label: `${b.bank_name} ****${b.account_no.replace(/\D/g, "").slice(-4)}` }))} />
        </section>
      </>)}
    </>
  );
}
