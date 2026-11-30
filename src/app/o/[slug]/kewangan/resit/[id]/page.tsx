import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { getSubscription, canWrite } from "@/lib/subscription";
import { CATEGORY_LABEL, METHOD_LABEL, rm2, tarikhPendek, todayMY, nextWorkingDay, isBankInOverdue, BANK_IN_LIMIT_CASH } from "@/lib/finance";
import { ringgitDalamPerkataan } from "@/lib/words";
import { PrintButton } from "../../../langganan/invois/[id]/PrintButton";
import { bankReceipt, cancelReceipt } from "../actions";

export default async function Resit({ params, searchParams }:
  { params: Promise<{ slug: string; id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug, id } = await params; const m = msg(await searchParams);
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.viewLedger(roles)) notFound();
  const { data: r } = await supabase.from("receipts").select("*").eq("id", id).eq("organization_id", org.id).maybeSingle();
  if (!r) notFound();
  const active = canWrite((await getSubscription(supabase, org.id)).state);
  const rec = can.recordFinance(roles) && active;
  const [{ data: banks }, { data: bankAcc }, { data: issuer }] = await Promise.all([
    rec && r.status === "sah" ? supabase.from("bank_accounts").select("id, bank_name, account_no").eq("organization_id", org.id).order("is_primary", { ascending: false }) : Promise.resolve({ data: [] as { id: string; bank_name: string; account_no: string }[] }),
    r.bank_account_id ? supabase.from("bank_accounts").select("bank_name, account_no").eq("id", r.bank_account_id).maybeSingle() : Promise.resolve({ data: null }),
    r.created_by ? supabase.from("profiles").select("full_name").eq("id", r.created_by).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const mask = (no: string) => "****" + no.replace(/\D/g, "").slice(-4);
  const overdue = isBankInOverdue({ status: r.status === "sah" ? "direkod" : r.status, total: r.amount, collection_date: r.receipt_date });
  const addr = [org.address, org.postcode, org.district].filter(Boolean).join(", ");

  return (
    <>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/o/${slug}/kewangan/resit`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Resit</Link>
        <PrintButton />
      </div>
      <div className="no-print"><Flash {...m} /></div>

      {r.status === "sah" && (
        <section className="card no-print mt-4" style={overdue ? { borderColor: "var(--red)" } : undefined}>
          <h2 className="card-title">Rekod bank-in</h2>
          {Number(r.amount) > BANK_IN_LIMIT_CASH && <p className="text-sm mb-3" style={{ color: overdue ? "var(--red)" : "var(--amb)", fontWeight: 700 }}>
            {overdue ? "Lewat: " : ""}Terimaan tunai melebihi RM1,000 perlu dibankkan sebelum atau pada {tarikhPendek(nextWorkingDay(r.receipt_date))}.</p>}
          {!active ? <p className="text-sm" style={{ color: "var(--mute)" }}>Langganan telah tamat. Sambung langganan untuk merekod bank-in.</p>
            : !rec ? <p className="text-sm" style={{ color: "var(--mute)" }}>Menunggu Bendahari merekod bank-in.</p>
            : (banks ?? []).length === 0 ? <p className="text-sm">Tiada akaun bank lagi. <Link href={`/o/${slug}/profil#bank`} style={{ color: "var(--pri)", fontWeight: 700 }}>Tambah akaun bank masjid</Link> dahulu.</p>
            : (
              <form action={bankReceipt.bind(null, slug, id)} className="form-grid" style={{ alignItems: "end" }}>
                <label className="field">Akaun bank<select className="input" name="bank" required>{(banks ?? []).map((b) => <option key={b.id} value={b.id}>{b.bank_name} {mask(b.account_no)}</option>)}</select></label>
                <label className="field">Tarikh bank-in<input className="input" type="date" name="date" defaultValue={todayMY()} min={r.receipt_date} max={todayMY()} required /></label>
                <label className="field">No. rujukan / slip (pilihan)<input className="input" name="ref" maxLength={80} /></label>
                <SubmitButton pendingText="Menyimpan…">Rekod bank-in {rm2(r.amount)}</SubmitButton>
              </form>
            )}
        </section>
      )}

      <article className="inv mt-4">
        <div className="flex justify-between gap-3 flex-wrap" style={{ fontSize: 12, color: "var(--mute)" }}><span>{org.registration_no ? `No. pendaftaran: ${org.registration_no}` : ""}</span><b>BR-KMS 005</b></div>
        <div style={{ textAlign: "center", margin: "8px 0 18px" }}>
          <div style={{ fontSize: 20, fontWeight: 800, textTransform: "uppercase" }}>{org.name}</div>
          {addr && <div style={{ fontSize: 13, color: "var(--mute)" }}>{addr}</div>}
          {org.phone && <div style={{ fontSize: 13, color: "var(--mute)" }}>Tel: {org.phone}</div>}
          <h1 style={{ fontSize: 24, margin: "14px 0 0", letterSpacing: ".08em" }}>RESIT RASMI</h1>
        </div>
        {r.status === "dibatalkan" && <div style={{ textAlign: "center", marginBottom: 14 }}><span className="inv-stamp" style={{ color: "#B3261E" }}>DIBATALKAN</span></div>}
        <dl className="inv-meta" style={{ gridTemplateColumns: "auto 1fr", marginBottom: 18 }}>
          <dt>No. resit</dt><dd style={{ textAlign: "left" }}>{r.receipt_no}</dd>
          <dt>Tarikh</dt><dd style={{ textAlign: "left" }}>{tarikhPendek(r.receipt_date)}</dd>
        </dl>
        <table><tbody>
          <tr><td style={{ width: "34%", color: "var(--mute)" }}>Diterima daripada</td><td><b>{r.received_from}</b></td></tr>
          <tr><td style={{ color: "var(--mute)" }}>Ringgit Malaysia</td><td>{ringgitDalamPerkataan(r.amount)}</td></tr>
          <tr><td style={{ color: "var(--mute)" }}>Bagi tujuan</td><td>{r.description}<br /><small style={{ color: "var(--mute)" }}>{CATEGORY_LABEL[r.category]}</small></td></tr>
          <tr><td style={{ color: "var(--mute)" }}>Cara bayaran</td><td>{METHOD_LABEL[r.method]}{r.method_ref ? ` · ${r.method === "cek" ? "No. cek " : "Rujukan "}${r.method_ref}` : ""}{bankAcc ? ` · ${bankAcc.bank_name} ${mask(bankAcc.account_no)}` : ""}</td></tr>
          <tr className="inv-total"><td style={{ fontSize: 18 }}>Jumlah</td><td style={{ fontSize: 22 }}>{rm2(r.amount)}</td></tr>
        </tbody></table>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 36 }}>
          <div style={{ textAlign: "center", minWidth: 220, fontSize: 13 }}><div className="kt-line" /><b>{issuer?.full_name ?? ""}</b><small style={{ display: "block", color: "var(--mute)" }}>Bendahari / Penerima</small></div>
        </div>
        {r.status === "dibatalkan" && <p className="inv-pay" style={{ marginTop: 18 }}>Dibatalkan: {r.cancel_reason}</p>}
        <p className="inv-foot">Resit ini dikeluarkan melalui IMARIX. {r.method === "cek" ? "Bayaran melalui cek tertakluk kepada cek dijelaskan oleh bank." : ""}</p>
      </article>

      {rec && r.status !== "dibatalkan" && (
        <details className="card no-print mt-4">
          <summary className="font-bold cursor-pointer" style={{ color: "var(--red)" }}>Batalkan resit ini</summary>
          <p className="text-sm my-3" style={{ color: "var(--mute)" }}>Nombor resit tidak digunakan semula. Sistem memos catatan pembalikan dan menyimpan sebabnya dalam log audit. Simpan salinan resit asal yang dibatalkan.</p>
          <form action={cancelReceipt.bind(null, slug, id)} className="grid gap-3" style={{ maxWidth: 480 }}>
            <label className="field">Sebab pembatalan<input className="input" name="reason" required minLength={5} maxLength={300} placeholder="cth. Tersilap nama pembayar" /></label>
            <SubmitButton className="btn" pendingText="Membatalkan…">Batalkan resit</SubmitButton>
          </form>
        </details>
      )}
    </>
  );
}
