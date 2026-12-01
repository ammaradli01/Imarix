import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { getSubscription, canWrite } from "@/lib/subscription";
import { rm2, tarikhPendek, CATEGORY_LABEL, VCAT_LABEL } from "@/lib/finance";
import { PrintButton } from "../../../langganan/invois/[id]/PrintButton";
import { rematch, deleteStatement } from "../actions";

type JL = { id: string; debit: number; credit: number; memo: string | null; journal_entries: { entry_no: string; entry_date: string; description: string } };

export default async function Penyesuaian({ params, searchParams }:
  { params: Promise<{ slug: string; id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug, id } = await params; const m = msg(await searchParams);
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.viewLedger(roles)) notFound();
  const { data: st } = await supabase.from("bank_statements").select("id, period_end, opening_balance, closing_balance, file_name, bank_account_id, bank_accounts(bank_name, account_no)").eq("id", id).eq("organization_id", org.id).maybeSingle();
  if (!st) notFound();
  const rec = can.recordFinance(roles) && canWrite((await getSubscription(supabase, org.id)).state);
  const { data: acc } = await supabase.from("accounts").select("id, key").eq("organization_id", org.id).eq("bank_account_id", st.bank_account_id).maybeSingle();
  const [{ data: lines }, { data: bal }, { data: ledger }, { data: matched }] = await Promise.all([
    supabase.from("bank_statement_lines").select("id, line_date, description, money_in, money_out, suggested, matched_line_id").eq("statement_id", id).order("line_date"),
    supabase.rpc("account_balances", { p_org: org.id, p_to: st.period_end }),
    supabase.from("journal_lines").select("id, debit, credit, memo, journal_entries!inner(entry_no, entry_date, description, status, reversal_of, source)")
      .eq("account_id", acc?.id ?? "00000000-0000-0000-0000-000000000000").eq("journal_entries.status", "dipos").is("journal_entries.reversal_of", null)
      .neq("journal_entries.source", "baki_awal").lte("journal_entries.entry_date", st.period_end).limit(2000),
    supabase.from("bank_statement_lines").select("matched_line_id").eq("organization_id", org.id).not("matched_line_id", "is", null).limit(10000),
  ]);
  const ledgerBal = Number(((bal ?? []) as { key: string; balance: number }[]).find((b) => b.key === acc?.key)?.balance ?? 0);
  const done = new Set((matched ?? []).map((x) => x.matched_line_id));
  const open = ((ledger ?? []) as unknown as JL[]).filter((l) => !done.has(l.id)).sort((a, b) => a.journal_entries.entry_date.localeCompare(b.journal_entries.entry_date));
  const notCredited = open.filter((l) => Number(l.debit) > 0), notCleared = open.filter((l) => Number(l.credit) > 0);
  const sumD = notCredited.reduce((a, l) => a + Number(l.debit), 0), sumC = notCleared.reduce((a, l) => a + Number(l.credit), 0);
  const adjusted = Number(st.closing_balance) + sumD - sumC;
  const unrec = (lines ?? []).filter((l) => !l.matched_line_id);
  const diff = Math.round((adjusted - ledgerBal) * 100) / 100;
  const b = st.bank_accounts as unknown as { bank_name: string; account_no: string };
  const q = (o: Record<string, string>) => new URLSearchParams(o).toString();
  const prefill = (l: NonNullable<typeof lines>[number]) => l.money_in > 0
    ? `/o/${slug}/kewangan/resit/baru?${q({ date: l.line_date, amount: String(l.money_in), desc: l.description.slice(0, 280), category: l.suggested && CATEGORY_LABEL[l.suggested] ? l.suggested : "harian", method: "pindahan", bank: st.bank_account_id, from: "Penyata bank" })}`
    : `/o/${slug}/kewangan/baucar/baru?${q({ date: l.line_date, amount: String(l.money_out), desc: l.description.slice(0, 380), category: l.suggested && VCAT_LABEL[l.suggested] ? l.suggested : "pelbagai", method: "pindahan", bank: st.bank_account_id, payee: "" })}`;
  const row = (l: JL, amt: number) => <tr key={l.id}><td>{tarikhPendek(l.journal_entries.entry_date)}</td><td>{l.journal_entries.entry_no}</td><td>{l.journal_entries.description}</td><td style={{ textAlign: "right" }}>{rm2(amt)}</td></tr>;

  return (
    <>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/o/${slug}/kewangan/penyata-bank`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Penyata bank</Link>
        <div className="flex gap-2">{rec && <form action={rematch.bind(null, slug, id)}><SubmitButton className="btn btn-sm" pendingText="…">Padankan semula</SubmitButton></form>}<PrintButton /></div>
      </div>
      <div className="no-print"><Flash {...m} /></div>
      <article className="inv mt-4" style={{ maxWidth: 900 }}>
        <div className="flex justify-between" style={{ fontSize: 12, color: "var(--mute)" }}><span>{org.name}</span><b>BR-KMS 020</b></div>
        <h1 style={{ textAlign: "center", fontSize: 22, margin: "6px 0 2px" }}>Penyata Penyesuaian Bank</h1>
        <p style={{ textAlign: "center", margin: "0 0 14px" }}>{b.bank_name} ****{b.account_no.replace(/\D/g, "").slice(-4)} · pada {tarikhPendek(st.period_end)}</p>
        <table className="bt rpt" style={{ minWidth: 0 }}><tbody>
          <tr className="tot"><td>Baki mengikut penyata bank</td><td>{rm2(st.closing_balance)}</td></tr>
          <tr><td>Tambah: terimaan belum dikreditkan oleh bank ({notCredited.length})</td><td>{rm2(sumD)}</td></tr>
          <tr><td>Tolak: cek / bayaran belum dijelaskan ({notCleared.length})</td><td>({rm2(sumC)})</td></tr>
          <tr className="tot"><td>Baki disesuaikan</td><td>{rm2(adjusted)}</td></tr>
          <tr className="tot"><td>Baki mengikut Buku Tunai (lajur bank)</td><td>{rm2(ledgerBal)}</td></tr>
          <tr className="bt-sub"><td>Perbezaan</td><td style={{ color: diff ? "var(--red)" : "var(--pri2)" }}>{diff ? rm2(diff) : "Tiada — seimbang"}</td></tr>
        </tbody></table>
        {diff !== 0 && <p className="text-sm mt-2" style={{ color: "var(--red)" }}>Perbezaan biasanya disebabkan transaksi dalam penyata yang belum direkod dalam IMARIX (lihat bawah), atau rekod yang tersilap amaun.</p>}

        {notCredited.length > 0 && <><h3 className="mt-4" style={{ fontSize: 15 }}>Terimaan belum dikreditkan</h3><table className="t">{<tbody>{notCredited.map((l) => row(l, Number(l.debit)))}</tbody>}</table></>}
        {notCleared.length > 0 && <><h3 className="mt-4" style={{ fontSize: 15 }}>Cek / bayaran belum dijelaskan</h3><table className="t"><tbody>{notCleared.map((l) => row(l, Number(l.credit)))}</tbody></table></>}

        <h3 className="mt-4" style={{ fontSize: 15 }}>Dalam penyata tetapi belum direkod ({unrec.length})</h3>
        {unrec.length === 0 ? <p className="text-sm" style={{ color: "var(--mute)" }}>Semua transaksi penyata sudah dipadankan.</p> : (
          <table className="t"><thead><tr><th>Tarikh</th><th>Keterangan</th><th style={{ textAlign: "right" }}>Masuk</th><th style={{ textAlign: "right" }}>Keluar</th><th>Cadangan</th><th className="no-print"></th></tr></thead>
            <tbody>{unrec.map((l) => (
              <tr key={l.id}><td>{tarikhPendek(l.line_date)}</td><td>{l.description}</td>
                <td style={{ textAlign: "right" }}>{l.money_in > 0 ? rm2(l.money_in) : ""}</td><td style={{ textAlign: "right" }}>{l.money_out > 0 ? rm2(l.money_out) : ""}</td>
                <td>{l.suggested ? (l.money_in > 0 ? CATEGORY_LABEL[l.suggested] : VCAT_LABEL[l.suggested]) ?? l.suggested : ""}</td>
                <td className="no-print">{rec && <Link href={prefill(l)} style={{ color: "var(--pri)", fontWeight: 700, whiteSpace: "nowrap" }}>{l.money_in > 0 ? "Keluarkan resit" : "Sediakan baucar"} →</Link>}</td></tr>))}</tbody></table>
        )}
        <p className="text-xs mt-2 no-print" style={{ color: "var(--mute)" }}>Selepas merekod, tekan &quot;Padankan semula&quot;. Padanan automatik: amaun dan arah sama, tarikh dalam 7 hari.</p>
        <div className="kt-sign" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <div><div className="kt-line" /><small style={{ color: "var(--ink)", fontWeight: 700 }}>Disediakan oleh</small><small>Bendahari</small></div>
          <div><div className="kt-line" /><small style={{ color: "var(--ink)", fontWeight: 700 }}>Disemak oleh</small><small>Pegawai Pengawal</small></div>
        </div>
      </article>
      {rec && <details className="no-print mt-4"><summary className="text-sm cursor-pointer" style={{ color: "var(--red)" }}>Padam penyata ini (jika tersilap fail)</summary>
        <form action={deleteStatement.bind(null, slug, id)} className="mt-2"><SubmitButton className="btn btn-sm" pendingText="…">Padam penyata</SubmitButton></form></details>}
    </>
  );
}
