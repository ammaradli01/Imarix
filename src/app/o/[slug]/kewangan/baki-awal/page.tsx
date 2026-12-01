import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { getSubscription, canWrite } from "@/lib/subscription";
import { rm2, tarikhPendek, todayMY } from "@/lib/finance";
import { setOpening, cancelOpening } from "./actions";

export default async function BakiAwal({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const m = msg(await searchParams);
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.viewLedger(roles)) notFound();
  const rec = can.recordFinance(roles) && canWrite((await getSubscription(supabase, org.id)).state);
  const [{ data: entry }, { data: banks }] = await Promise.all([
    supabase.from("journal_entries").select("id, entry_date, entry_no").eq("organization_id", org.id).eq("source", "baki_awal").eq("status", "dipos").maybeSingle(),
    supabase.from("bank_accounts").select("id, bank_name, account_no").eq("organization_id", org.id).order("is_primary", { ascending: false }),
  ]);
  const { data: lines } = entry ? await supabase.from("journal_lines").select("debit, credit, accounts(name)").eq("entry_id", entry.id) : { data: null };
  const year = todayMY().slice(0, 4);
  const mask = (no: string) => "****" + no.replace(/\D/g, "").slice(-4);

  return (
    <>
      <Link href={`/o/${slug}/kewangan`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Kewangan</Link>
      <h1 className="page" style={{ marginTop: 8 }}>Baki awal</h1>
      <p className="sub">Baki tunai dan bank masjid pada hari mula menggunakan IMARIX. Biasanya 1 Januari, supaya Penyata Kewangan Tahunan lengkap untuk setahun.</p>
      <Flash {...m} />
      {entry ? (
        <section className="card mt-4">
          <h2 className="card-title">Baki awal pada {tarikhPendek(entry.entry_date)}</h2>
          <table className="t"><tbody>{(lines ?? []).map((l, i) => (
            <tr key={i}><td>{(l.accounts as unknown as { name: string } | null)?.name}</td><td style={{ textAlign: "right" }}>{Number(l.debit) ? rm2(l.debit) : ""}</td><td style={{ textAlign: "right" }}>{Number(l.credit) ? rm2(l.credit) : ""}</td></tr>
          ))}</tbody></table>
          <p className="text-xs mt-2" style={{ color: "var(--mute)" }}>Debit: wang yang ada. Kredit: dana masjid (am dan amanah). Rujukan {entry.entry_no}.</p>
          {rec && (
            <details className="mt-4"><summary className="text-sm font-bold cursor-pointer" style={{ color: "var(--red)" }}>Tersilap? Batalkan baki awal</summary>
              <form action={cancelOpening.bind(null, slug, org.id)} className="grid gap-3 mt-3" style={{ maxWidth: 480 }}>
                <label className="field">Sebab<input className="input" name="reason" required minLength={5} maxLength={300} /></label>
                <SubmitButton className="btn" pendingText="…">Batalkan baki awal</SubmitButton>
              </form></details>
          )}
        </section>
      ) : !rec ? <p className="card mt-4 text-sm">Baki awal belum dimasukkan oleh Bendahari.</p> : (
        <form action={setOpening.bind(null, slug, org.id, (banks ?? []).map((b) => b.id))} className="card mt-4 grid gap-4" style={{ maxWidth: 640 }}>
          <label className="field">Tarikh baki<input className="input" type="date" name="date" defaultValue={`${year}-01-01`} max={todayMY()} required /><small>Baki pada permulaan hari ini. Semua rekod dalam IMARIX mesti pada atau selepas tarikh ini.</small></label>
          <label className="field">Tunai di tangan (RM)<input className="input" name="cash" inputMode="decimal" placeholder="0.00" /></label>
          {(banks ?? []).length === 0 && <p className="text-sm" style={{ color: "var(--red)" }}>Tiada akaun bank. <Link href={`/o/${slug}/profil#bank`} style={{ fontWeight: 700, color: "inherit" }}>Tambah akaun bank</Link> dahulu jika masjid ada akaun bank.</p>}
          {(banks ?? []).map((b) => (
            <label key={b.id} className="field">Baki {b.bank_name} {mask(b.account_no)} (RM)<input className="input" name={`bank_${b.id}`} inputMode="decimal" placeholder="0.00" /><small>Ikut penyata bank pada tarikh di atas.</small></label>
          ))}
          <label className="field">Daripada jumlah di atas, berapa dana amanah / khas? (RM, pilihan)<input className="input" name="restricted" inputMode="decimal" placeholder="0.00" /><small>Contoh: baki tabung pembangunan yang hanya boleh digunakan untuk tujuan itu.</small></label>
          <SubmitButton pendingText="Menyimpan…">Simpan baki awal</SubmitButton>
        </form>
      )}
    </>
  );
}
