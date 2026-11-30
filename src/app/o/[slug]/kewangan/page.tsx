import Link from "next/link";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { getSubscription, canWrite } from "@/lib/subscription";
import { KIND_LABEL, rm2, tarikhPendek, isBankInOverdue, nextWorkingDay, todayMY } from "@/lib/finance";

export default async function Kewangan({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const m = msg(await searchParams);
  const { supabase, org, roles } = await getOrgContext(slug);
  const active = canWrite((await getSubscription(supabase, org.id)).state);
  const ledger = can.viewLedger(roles), rec = can.recordFinance(roles) && active;
  const month = todayMY().slice(0, 7);
  const [{ data: open }, { data: monthRows }, { data: recent }, bal] = await Promise.all([
    supabase.from("collections").select("id, collection_no, collection_date, total, status").eq("organization_id", org.id).eq("status", "direkod").order("collection_date"),
    supabase.from("collections").select("total, kind").eq("organization_id", org.id).neq("status", "dibatalkan").gte("collection_date", `${month}-01`),
    supabase.from("collections").select("id, collection_no, collection_date, kind, total, status").eq("organization_id", org.id).order("created_at", { ascending: false }).limit(5),
    ledger ? supabase.rpc("account_balances", { p_org: org.id }) : Promise.resolve({ data: null }),
  ]);
  const balances = (bal.data ?? []) as { key: string; name: string; type: string; balance: number }[];
  const cash = balances.find((b) => b.key === "tunai")?.balance ?? 0;
  const banks = balances.filter((b) => b.key.startsWith("bank_"));
  const bankTotal = banks.reduce((a, b) => a + Number(b.balance), 0);
  const monthTotal = (monthRows ?? []).reduce((a, r) => a + Number(r.total), 0);
  const unbanked = (open ?? []).reduce((a, r) => a + Number(r.total), 0);
  const overdue = (open ?? []).filter(isBankInOverdue);

  const cards: [string, string, string?][] = [
    ["Kutipan bulan ini", rm2(monthTotal), `${(monthRows ?? []).length} kutipan`],
    ["Belum dibankkan", rm2(unbanked), `${(open ?? []).length} kutipan`],
    ...(ledger ? [["Tunai di tangan", rm2(cash)] as [string, string], ["Baki bank", rm2(bankTotal), `${banks.length} akaun`] as [string, string, string]] : []),
  ];
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="page">Kewangan</h1><p className="sub" style={{ marginBottom: 0 }}>Ringkasan wang masuk dan baki {org.name}.</p></div>
        {rec && <Link className="btn btn-pri" href={`/o/${slug}/kewangan/kutipan/baru`}>+ Rekod kutipan</Link>}
      </div>
      <Flash {...m} />
      {!active && <div className="alert alert-err mt-4" role="status">Langganan masjid ini telah tamat. Rekod boleh dilihat dan dicetak, tetapi rekod kewangan baharu hanya boleh dibuat selepas langganan disambung.{can.manageBilling(roles) && <> <Link href={`/o/${slug}/langganan`} style={{ fontWeight: 700, color: "inherit" }}>Sambung langganan →</Link></>}</div>}

      {overdue.length > 0 && (
        <div className="alert alert-err mt-4" role="alert">
          <b>{overdue.length} kutipan melebihi RM1,000 lewat dibankkan.</b> Garis panduan: bank-kan pada hari yang sama atau hari bekerja berikutnya.
          <ul className="mt-2">{overdue.map((c) => <li key={c.id}><Link href={`/o/${slug}/kewangan/kutipan/${c.id}`} style={{ fontWeight: 700, color: "inherit" }}>{c.collection_no}</Link> · {rm2(c.total)} · patut dibankkan sebelum {tarikhPendek(nextWorkingDay(c.collection_date))}</li>)}</ul>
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
          <div className="flex items-center justify-between gap-2 mb-3"><h2 className="card-title" style={{ margin: 0 }}>Kutipan terkini</h2><Link className="text-sm font-bold" style={{ color: "var(--pri)" }} href={`/o/${slug}/kewangan/kutipan`}>Semua →</Link></div>
          {(recent ?? []).length === 0 ? <p className="text-sm" style={{ color: "var(--mute)" }}>Belum ada kutipan.{rec && " Mula dengan merekod kutipan Jumaat terakhir."}</p> : (
            <div className="grid gap-2">{(recent ?? []).map((r) => (
              <Link key={r.id} href={`/o/${slug}/kewangan/kutipan/${r.id}`} className="check" style={r.status === "dibatalkan" ? { opacity: .55 } : undefined}>
                <span style={{ flex: 1 }}><b className="block text-[14.5px]">{KIND_LABEL[r.kind]} · {tarikhPendek(r.collection_date)}</b><small style={{ color: "var(--mute)" }}>{r.collection_no} · {r.status === "direkod" ? "Belum dibankkan" : r.status === "dibankkan" ? "Dibankkan" : "Dibatalkan"}</small></span>
                <b style={{ whiteSpace: "nowrap" }}>{rm2(r.total)}</b>
              </Link>
            ))}</div>
          )}
        </section>
        <section className="card">
          <h2 className="card-title">Modul kewangan</h2>
          <ul className="grid gap-2 text-sm">
            <li><span className="badge">Sedia</span> <Link href={`/o/${slug}/kewangan/kutipan`} style={{ color: "var(--pri)", fontWeight: 700 }}>Kutipan (BR-KMS 003)</Link></li>
            {["Resit rasmi (BR-KMS 005)", "Baucar bayaran (BR-KMS 007)", "Buku Tunai (BR-KMS 002)", "Penyata bank dengan AI", "Import rekod lama dan baki awal", "Laporan BR-KMS 018, 019, 020"].map((x) => <li key={x}><span className="badge badge-n">Akan datang</span> {x}</li>)}
          </ul>
          {ledger && banks.length > 0 && (<>
            <h3 className="font-bold mt-4 mb-2 text-sm">Baki mengikut akaun</h3>
            <ul className="grid gap-1 text-sm">{[{ name: "Tunai di tangan", balance: cash }, ...banks].map((b) => <li key={b.name} className="flex justify-between gap-2"><span>{b.name}</span><b>{rm2(b.balance)}</b></li>)}</ul>
            <p className="text-xs mt-2" style={{ color: "var(--mute)" }}>Baki dikira daripada rekod dalam IMARIX sahaja. Baki awal sebelum IMARIX belum dimasukkan.</p>
          </>)}
        </section>
      </div>
    </>
  );
}
