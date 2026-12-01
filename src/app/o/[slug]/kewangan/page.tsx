import Link from "next/link";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { getSubscription, canWrite } from "@/lib/subscription";
import { KIND_LABEL, CATEGORY_LABEL, rm2, tarikhPendek, isBankInOverdue, nextWorkingDay, todayMY } from "@/lib/finance";

export default async function Kewangan({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const m = msg(await searchParams);
  const { supabase, org, roles, user } = await getOrgContext(slug);
  const active = canWrite((await getSubscription(supabase, org.id)).state);
  const ledger = can.viewLedger(roles), rec = can.recordFinance(roles) && active;
  const month = todayMY().slice(0, 7);
  const { data: opening } = rec ? await supabase.from("journal_entries").select("id").eq("organization_id", org.id).eq("source", "baki_awal").eq("status", "dipos").maybeSingle() : { data: { id: "" } };
  const empty = Promise.resolve({ data: [] as never[] });
  const [{ data: openC }, { data: monthC }, { data: recentC }, bal, { data: openR }, { data: monthR }, { data: recentR }, { data: pend }, { data: paidM }] = await Promise.all([
    supabase.from("collections").select("id, collection_no, collection_date, total, status").eq("organization_id", org.id).eq("status", "direkod").order("collection_date"),
    supabase.from("collections").select("total").eq("organization_id", org.id).neq("status", "dibatalkan").gte("collection_date", `${month}-01`),
    supabase.from("collections").select("id, collection_no, collection_date, kind, total, status, created_at").eq("organization_id", org.id).order("created_at", { ascending: false }).limit(6),
    ledger ? supabase.rpc("account_balances", { p_org: org.id }) : Promise.resolve({ data: null }),
    ledger ? supabase.from("receipts").select("id, receipt_no, receipt_date, amount, status").eq("organization_id", org.id).eq("status", "sah").order("receipt_date") : empty,
    ledger ? supabase.from("receipts").select("amount").eq("organization_id", org.id).neq("status", "dibatalkan").gte("receipt_date", `${month}-01`) : empty,
    ledger ? supabase.from("receipts").select("id, receipt_no, receipt_date, category, received_from, amount, status, created_at").eq("organization_id", org.id).order("created_at", { ascending: false }).limit(6) : empty,
    ledger ? supabase.from("payment_vouchers").select("id, voucher_no, payee, amount, status, prepared_by").eq("organization_id", org.id).in("status", ["menunggu", "diluluskan"]).order("voucher_date") : empty,
    ledger ? supabase.from("payment_vouchers").select("amount").eq("organization_id", org.id).eq("status", "dibayar").gte("paid_on", `${month}-01`) : empty,
  ]);
  const pending = (pend ?? []) as { id: string; voucher_no: string; payee: string; amount: number; status: string; prepared_by: string }[];
  const waiting = pending.filter((p) => p.status === "menunggu");
  const toApprove = roles.includes("chairman") ? waiting.filter((p) => p.prepared_by !== user.id) : [];
  const toPay = pending.filter((p) => p.status === "diluluskan");
  const paidMonth = ((paidM ?? []) as { amount: number }[]).reduce((a, r) => a + Number(r.amount), 0);
  type Open = { id: string; no: string; date: string; total: number; href: string };
  const open: Open[] = [
    ...(openC ?? []).map((c) => ({ id: c.id, no: c.collection_no, date: c.collection_date, total: Number(c.total), href: `kutipan/${c.id}` })),
    ...((openR ?? []) as { id: string; receipt_no: string; receipt_date: string; amount: number }[]).map((r) => ({ id: r.id, no: r.receipt_no, date: r.receipt_date, total: Number(r.amount), href: `resit/${r.id}` })),
  ];
  const recent = [
    ...(recentC ?? []).map((c) => ({ id: c.id, href: `kutipan/${c.id}`, title: KIND_LABEL[c.kind], no: c.collection_no, date: c.collection_date, total: c.total, status: c.status, at: c.created_at })),
    ...((recentR ?? []) as { id: string; receipt_no: string; receipt_date: string; category: string; received_from: string; amount: number; status: string; created_at: string }[])
      .map((r) => ({ id: r.id, href: `resit/${r.id}`, title: `${CATEGORY_LABEL[r.category]} · ${r.received_from}`, no: r.receipt_no, date: r.receipt_date, total: r.amount, status: r.status === "sah" ? "direkod" : r.status, at: r.created_at })),
  ].sort((x, y) => (x.at < y.at ? 1 : -1)).slice(0, 6);
  const balances = (bal.data ?? []) as { key: string; name: string; type: string; balance: number }[];
  const cash = balances.find((b) => b.key === "tunai")?.balance ?? 0;
  const banks = balances.filter((b) => b.key.startsWith("bank_"));
  const bankTotal = banks.reduce((a, b) => a + Number(b.balance), 0);
  const monthRows = [...(monthC ?? []).map((r) => Number(r.total)), ...((monthR ?? []) as { amount: number }[]).map((r) => Number(r.amount))];
  const monthTotal = monthRows.reduce((a, n) => a + n, 0);
  const unbanked = open.reduce((a, r) => a + r.total, 0);
  const overdue = open.filter((o) => isBankInOverdue({ status: "direkod", total: o.total, collection_date: o.date }));

  const cards: [string, string, string?][] = [
    ["Terimaan bulan ini", rm2(monthTotal), `${monthRows.length} rekod`],
    ["Tunai belum dibankkan", rm2(unbanked), `${open.length} rekod`],
    ...(ledger ? [["Bayaran bulan ini", rm2(paidMonth)] as [string, string], ["Tunai di tangan", rm2(cash)] as [string, string], ["Baki bank", rm2(bankTotal), `${banks.length} akaun`] as [string, string, string]] : []),
  ];
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="page">Kewangan</h1><p className="sub" style={{ marginBottom: 0 }}>Ringkasan wang masuk dan baki {org.name}.</p></div>
        {rec && <div className="flex flex-wrap gap-2"><Link className="btn btn-pri" href={`/o/${slug}/kewangan/kutipan/baru`}>+ Rekod kutipan</Link><Link className="btn" href={`/o/${slug}/kewangan/resit/baru`}>+ Keluarkan resit</Link><Link className="btn" href={`/o/${slug}/kewangan/baucar/baru`}>+ Sediakan baucar</Link></div>}
      </div>
      <Flash {...m} />
      {rec && !opening && <p className="alert mt-3" style={{ background: "#FFF8E6", border: "1px solid #F1D48A" }}><b>Langkah pertama:</b> masukkan <Link href={`/o/${slug}/kewangan/baki-awal`} style={{ color: "var(--pri)", fontWeight: 700 }}>baki awal tunai dan bank</Link> supaya Buku Tunai dan laporan tepat. Ada rekod lama? <Link href={`/o/${slug}/kewangan/import`} style={{ color: "var(--pri)", fontWeight: 700 }}>Import</Link> selepas itu.</p>}
      {!active && <div className="alert alert-err mt-4" role="status">Langganan masjid ini telah tamat. Rekod boleh dilihat dan dicetak, tetapi rekod kewangan baharu hanya boleh dibuat selepas langganan disambung.{can.manageBilling(roles) && <> <Link href={`/o/${slug}/langganan`} style={{ fontWeight: 700, color: "inherit" }}>Sambung langganan →</Link></>}</div>}

      {toApprove.length > 0 && active && (
        <div className="alert mt-4" role="status" style={{ background: "var(--ambbg)", color: "var(--amb)" }}>
          <b>{toApprove.length} baucar menunggu kelulusan.</b>
          <ul className="mt-2">{toApprove.map((p) => <li key={p.id}><Link href={`/o/${slug}/kewangan/baucar/${p.id}`} style={{ fontWeight: 700, color: "inherit" }}>{p.voucher_no}</Link> · {p.payee} · {rm2(p.amount)}</li>)}</ul>
        </div>
      )}
      {rec && toPay.length > 0 && (
        <div className="alert alert-ok mt-4" role="status"><b>{toPay.length} baucar telah diluluskan dan menunggu bayaran.</b> <Link href={`/o/${slug}/kewangan/baucar?tab=diluluskan`} style={{ fontWeight: 700, color: "inherit" }}>Lihat →</Link></div>
      )}
      {overdue.length > 0 && (
        <div className="alert alert-err mt-4" role="alert">
          <b>{overdue.length} terimaan tunai melebihi RM1,000 lewat dibankkan.</b> Garis panduan: bank-kan pada hari yang sama atau hari bekerja berikutnya.
          <ul className="mt-2">{overdue.map((c) => <li key={c.id}><Link href={`/o/${slug}/kewangan/${c.href}`} style={{ fontWeight: 700, color: "inherit" }}>{c.no}</Link> · {rm2(c.total)} · patut dibankkan sebelum {tarikhPendek(nextWorkingDay(c.date))}</li>)}</ul>
        </div>
      )}

      <section className="grid gap-3 mt-5" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
        {cards.map(([k, v, s]) => (
          <div key={k} className="card"><div className="text-xs font-bold" style={{ color: "var(--mute)" }}>{k}</div>
            <div className="serif" style={{ fontSize: 28, color: "var(--pri2)", lineHeight: 1.15 }}>{v}</div>{s && <small style={{ color: "var(--mute)" }}>{s}</small>}</div>
        ))}
      </section>

      <div className="grid gap-4 md:grid-cols-2 mt-5">
        <section className="card">
          <div className="flex items-center justify-between gap-2 mb-3"><h2 className="card-title" style={{ margin: 0 }}>Terimaan terkini</h2>
            <span className="text-sm"><Link className="font-bold" style={{ color: "var(--pri)" }} href={`/o/${slug}/kewangan/kutipan`}>Kutipan</Link>{ledger && <> · <Link className="font-bold" style={{ color: "var(--pri)" }} href={`/o/${slug}/kewangan/resit`}>Resit</Link></>}</span></div>
          {recent.length === 0 ? <p className="text-sm" style={{ color: "var(--mute)" }}>Belum ada terimaan.{rec && " Mula dengan merekod kutipan Jumaat terakhir."}</p> : (
            <div className="grid gap-2">{recent.map((r) => (
              <Link key={r.id} href={`/o/${slug}/kewangan/${r.href}`} className="check" style={r.status === "dibatalkan" ? { opacity: .55 } : undefined}>
                <span style={{ flex: 1, minWidth: 0 }}><b className="block text-[14.5px]">{r.title}</b><small style={{ color: "var(--mute)" }}>{r.no} · {tarikhPendek(r.date)} · {r.status === "direkod" ? "Belum dibankkan" : r.status === "dibankkan" ? "Dalam bank" : "Dibatalkan"}</small></span>
                <b style={{ whiteSpace: "nowrap" }}>{rm2(r.total)}</b>
              </Link>
            ))}</div>
          )}
        </section>
        <section className="card">
          <h2 className="card-title">Modul kewangan</h2>
          <ul className="grid gap-2 text-sm">
            <li><span className="badge">Sedia</span> <Link href={`/o/${slug}/kewangan/kutipan`} style={{ color: "var(--pri)", fontWeight: 700 }}>Kutipan (BR-KMS 003)</Link></li>
            <li><span className="badge">Sedia</span> {ledger ? <Link href={`/o/${slug}/kewangan/resit`} style={{ color: "var(--pri)", fontWeight: 700 }}>Resit rasmi (BR-KMS 005)</Link> : "Resit rasmi (BR-KMS 005)"}</li>
            <li><span className="badge">Sedia</span> {ledger ? <Link href={`/o/${slug}/kewangan/baucar`} style={{ color: "var(--pri)", fontWeight: 700 }}>Baucar bayaran dan kelulusan (BR-KMS 007)</Link> : "Baucar bayaran (BR-KMS 007)"}</li>
            {([["buku-tunai", "Buku Tunai (BR-KMS 002)"], ["laporan", "Laporan BR-KMS 018 dan 019"], ["penyata-bank", "Penyata bank dan penyesuaian (BR-KMS 020)"], ["baki-awal", "Baki awal"], ...(rec ? [["import", "Import rekod lama"]] : [])] as [string, string][]).map(([h, l]) => (
              <li key={h}><span className="badge">Sedia</span> {ledger ? <Link href={`/o/${slug}/kewangan/${h}`} style={{ color: "var(--pri)", fontWeight: 700 }}>{l}</Link> : l}</li>))}
          </ul>
          {ledger && banks.length > 0 && (<>
            <h3 className="font-bold mt-4 mb-2 text-sm">Baki mengikut akaun</h3>
            <ul className="grid gap-1 text-sm">{[{ name: "Tunai di tangan", balance: cash }, ...banks].map((b) => <li key={b.name} className="flex justify-between gap-2"><span>{b.name}</span><b>{rm2(b.balance)}</b></li>)}</ul>
            <p className="text-xs mt-2" style={{ color: "var(--mute)" }}>Baki dikira daripada rekod dalam IMARIX, termasuk baki awal jika telah dimasukkan.</p>
          </>)}
        </section>
      </div>
    </>
  );
}
