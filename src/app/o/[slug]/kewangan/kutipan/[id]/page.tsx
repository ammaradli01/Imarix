import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { DENOMS, KIND_LABEL, rm2, tarikhPendek, todayMY, nextWorkingDay, isBankInOverdue, BANK_IN_LIMIT_CASH } from "@/lib/finance";
import { getSubscription, canWrite } from "@/lib/subscription";
import { PrintButton } from "../../../langganan/invois/[id]/PrintButton";
import { bankCollection, cancelCollection } from "../actions";

export default async function Kutipan({ params, searchParams }:
  { params: Promise<{ slug: string; id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug, id } = await params; const m = msg(await searchParams);
  const { supabase, org, roles } = await getOrgContext(slug);
  const { data: c } = await supabase.from("collections").select("*").eq("id", id).eq("organization_id", org.id).maybeSingle();
  if (!c) notFound();
  const active = canWrite((await getSubscription(supabase, org.id)).state);
  const rec = can.recordFinance(roles) && active;
  const { data: banks } = rec && c.status === "direkod"
    ? await supabase.from("bank_accounts").select("id, bank_name, account_no, is_primary").eq("organization_id", org.id).order("is_primary", { ascending: false })
    : { data: [] as { id: string; bank_name: string; account_no: string; is_primary: boolean }[] };
  const { data: bankAcc } = c.bank_account_id ? await supabase.from("bank_accounts").select("bank_name, account_no").eq("id", c.bank_account_id).maybeSingle() : { data: null };
  const den = (c.denominations ?? {}) as Record<string, number>;
  const notes = DENOMS.filter((d) => d.value >= 1), coins = DENOMS.filter((d) => d.value < 1);
  const sub = (list: typeof DENOMS[number][]) => list.reduce((a, d) => a + (den[d.key] ?? 0) * Math.round(d.value * 100), 0) / 100;
  const overdue = isBankInOverdue(c);
  const mask = (no: string) => "****" + no.replace(/\D/g, "").slice(-4);

  return (
    <>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/o/${slug}/kewangan/kutipan`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Kutipan</Link>
        <PrintButton />
      </div>
      <div className="no-print"><Flash {...m} /></div>

      {c.status === "direkod" && (
        <section className="card no-print mt-4" style={overdue ? { borderColor: "var(--red)" } : undefined}>
          <h2 className="card-title">Rekod bank-in</h2>
          {Number(c.total) > BANK_IN_LIMIT_CASH && (
            <p className="text-sm mb-3" style={{ color: overdue ? "var(--red)" : "var(--amb)", fontWeight: 700 }}>
              {overdue ? `Lewat: kutipan melebihi RM1,000 sepatutnya dibankkan sebelum ${tarikhPendek(nextWorkingDay(c.collection_date))}.`
                : `Kutipan melebihi RM1,000: bank-kan sebelum atau pada ${tarikhPendek(nextWorkingDay(c.collection_date))}.`}
            </p>)}
          {!active ? <p className="text-sm" style={{ color: "var(--mute)" }}>Langganan telah tamat. Sambung langganan untuk merekod bank-in.</p> : rec ? ((banks ?? []).length === 0 ? (
            <p className="text-sm">Tiada akaun bank lagi. <Link href={`/o/${slug}/profil#bank`} style={{ color: "var(--pri)", fontWeight: 700 }}>Tambah akaun bank masjid</Link> dahulu.</p>
          ) : (
            <form action={bankCollection.bind(null, slug, id)} className="form-grid" style={{ alignItems: "end" }}>
              <label className="field">Akaun bank<select className="input" name="bank" required>{(banks ?? []).map((b) => <option key={b.id} value={b.id}>{b.bank_name} {mask(b.account_no)}</option>)}</select></label>
              <label className="field">Tarikh bank-in<input className="input" type="date" name="date" defaultValue={todayMY()} min={c.collection_date} max={todayMY()} required /></label>
              <label className="field">No. rujukan / slip (pilihan)<input className="input" name="ref" maxLength={80} /></label>
              <SubmitButton pendingText="Menyimpan…">Rekod bank-in {rm2(c.total)}</SubmitButton>
            </form>
          )) : <p className="text-sm" style={{ color: "var(--mute)" }}>Menunggu Bendahari merekod bank-in.</p>}
        </section>
      )}

      <article className="inv mt-4">
        <div className="flex justify-between gap-3 flex-wrap" style={{ fontSize: 12, color: "var(--mute)" }}><span>{org.name}</span><b>BR-KMS 003</b></div>
        <h1 style={{ textAlign: "center", fontSize: 26, margin: "10px 0 4px" }}>Penyata Kutipan Tabung</h1>
        <p style={{ textAlign: "center", margin: "0 0 18px", fontSize: 14 }}>{org.name}</p>
        {c.status === "dibatalkan" && <div style={{ textAlign: "center", marginBottom: 14 }}><span className="inv-stamp" style={{ color: "#B3261E" }}>DIBATALKAN</span></div>}
        <dl className="inv-meta" style={{ gridTemplateColumns: "auto 1fr", marginBottom: 18 }}>
          <dt>No. kutipan</dt><dd style={{ textAlign: "left" }}>{c.collection_no}</dd>
          <dt>Tarikh</dt><dd style={{ textAlign: "left" }}>{tarikhPendek(c.collection_date)}</dd>
          <dt>Jenis</dt><dd style={{ textAlign: "left" }}>{KIND_LABEL[c.kind]}{c.source_label ? ` — ${c.source_label}` : ""}</dd>
        </dl>
        <div className="kt-print">
          {[["Wang kertas", notes], ["Syiling", coins]].map(([t, list]) => (
            <table key={t as string}><thead><tr><th>{t as string}</th><th className="r">Bilangan</th><th className="r">Jumlah</th></tr></thead>
              <tbody>{(list as typeof DENOMS[number][]).map((d) => (
                <tr key={d.key}><td>{d.label}</td><td className="r">{den[d.key] ?? 0}</td><td className="r">{rm2((den[d.key] ?? 0) * d.value)}</td></tr>
              ))}<tr className="inv-total"><td>Jumlah {(t as string).toLowerCase()}</td><td></td><td className="r">{rm2(sub(list as typeof DENOMS[number][]))}</td></tr></tbody></table>
          ))}
        </div>
        <table style={{ marginTop: 6 }}><tbody><tr className="inv-total"><td style={{ fontSize: 19 }}>JUMLAH KUTIPAN</td><td className="r" style={{ fontSize: 19 }}>{rm2(c.total)}</td></tr></tbody></table>

        <div className="kt-sign">
          {(c.counters as string[]).map((n, i) => (<div key={i}><div className="kt-line" /><b>{n}</b><small>Pengira {i + 1}</small></div>))}
        </div>

        <div className="inv-pay" style={{ marginTop: 18 }}>
          {c.status === "dibankkan" ? <>Dibankkan pada <b>{tarikhPendek(c.banked_on)}</b>{bankAcc && <> ke {bankAcc.bank_name} {mask(bankAcc.account_no)}</>}{c.bank_ref && <>, rujukan <b>{c.bank_ref}</b></>}.</>
            : c.status === "dibatalkan" ? <>Dibatalkan: {c.cancel_reason}</> : <>Belum dibankkan.</>}
          {c.note && <><br />Catatan: {c.note}</>}
        </div>
        <p className="inv-foot">Direkod dalam IMARIX. Jurnal: Debit Tunai di tangan, Kredit {KIND_LABEL[c.kind]}.</p>
      </article>

      {rec && c.status !== "dibatalkan" && (
        <details className="card no-print mt-4">
          <summary className="font-bold cursor-pointer" style={{ color: "var(--red)" }}>Batalkan kutipan ini</summary>
          <p className="text-sm my-3" style={{ color: "var(--mute)" }}>Rekod tidak dipadam. Sistem memos catatan pembalikan{c.status === "dibankkan" ? " (termasuk bank-in)" : ""} dan menyimpan sebabnya dalam log audit.</p>
          <form action={cancelCollection.bind(null, slug, id)} className="grid gap-3" style={{ maxWidth: 480 }}>
            <label className="field">Sebab pembatalan<input className="input" name="reason" required minLength={5} maxLength={300} placeholder="cth. Tersilap jumlah, akan direkod semula" /></label>
            <SubmitButton className="btn" pendingText="Membatalkan…">Batalkan kutipan</SubmitButton>
          </form>
        </details>
      )}
    </>
  );
}
