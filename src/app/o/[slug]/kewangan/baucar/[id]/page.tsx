import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { getSubscription, canWrite } from "@/lib/subscription";
import { VCAT_LABEL, VMETHOD_LABEL, TIER_TEXT, VSTATUS as ST, rm2, tarikhPendek, todayMY } from "@/lib/finance";
import { ringgitDalamPerkataan } from "@/lib/words";
import { PrintButton } from "../../../langganan/invois/[id]/PrintButton";
import { approveVoucher, rejectVoucher, payVoucher, cancelVoucher } from "../actions";

export default async function Baucar({ params, searchParams }:
  { params: Promise<{ slug: string; id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug, id } = await params; const m = msg(await searchParams);
  const { supabase, org, roles, user } = await getOrgContext(slug);
  if (!can.viewLedger(roles)) notFound();
  const { data: v } = await supabase.from("payment_vouchers").select("*").eq("id", id).eq("organization_id", org.id).maybeSingle();
  if (!v) notFound();
  const active = canWrite((await getSubscription(supabase, org.id)).state);
  const [{ data: approvals }, { data: bank }, { data: treasurers }] = await Promise.all([
    supabase.from("voucher_approvals").select("approver_id, capacity, note, created_at").eq("voucher_id", id).order("created_at"),
    supabase.from("bank_accounts").select("bank_name, account_no").eq("id", v.bank_account_id).maybeSingle(),
    supabase.from("memberships").select("user_id").eq("organization_id", org.id).eq("role", "treasurer").eq("status", "active"),
  ]);
  const ids = [v.prepared_by, v.paid_by, ...(approvals ?? []).map((a) => a.approver_id)].filter(Boolean) as string[];
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const name = (uid: string | null) => (people ?? []).find((p) => p.id === uid)?.full_name ?? "";
  const pp = (approvals ?? []).find((a) => a.capacity === "pegawai_pengawal");
  const bd = (approvals ?? []).find((a) => a.capacity === "bendahari");
  const preparerIsTreasurer = (treasurers ?? []).some((t) => t.user_id === v.prepared_by);

  const mine = v.prepared_by === user.id;
  const approvedByMe = (approvals ?? []).some((a) => a.approver_id === user.id);
  const isChair = roles.includes("chairman"), isTreas = roles.includes("treasurer");
  const canApprove = active && v.status === "menunggu" && !mine && !approvedByMe &&
    ((isChair && !pp) || (v.tier === 2 && isTreas && !bd && !preparerIsTreasurer));
  const canReject = active && v.status === "menunggu" && !mine && (isChair || isTreas);
  const canPay = active && v.status === "diluluskan" && can.recordFinance(roles);
  const canCancel = active && can.recordFinance(roles) && ["menunggu", "diluluskan", "dibayar", "ditolak"].includes(v.status);
  const waitingFor = v.status !== "menunggu" ? "" : [!pp && "Pegawai Pengawal (Nazir/Pengerusi)", v.tier === 2 && !bd && !preparerIsTreasurer && "Bendahari"].filter(Boolean).join(" dan ");
  const mask = (no: string) => "****" + no.replace(/\D/g, "").slice(-4);

  return (
    <>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/o/${slug}/kewangan/baucar`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Baucar</Link>
        <PrintButton />
      </div>
      <div className="no-print"><Flash {...m} /></div>

      <section className="card no-print mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className={ST[v.status][1]}>{ST[v.status][0]}</span><small style={{ color: "var(--mute)" }}>{TIER_TEXT[v.tier]}</small></div>
        {v.status === "menunggu" && <p className="text-sm mt-2">Menunggu kelulusan: <b>{waitingFor}</b>{mine && " · Anda penyedia baucar ini dan tidak boleh meluluskannya."}</p>}
        {v.status === "ditolak" && <p className="text-sm mt-2" style={{ color: "var(--red)" }}>Ditolak: {v.rejected_reason}</p>}
        {!active && <p className="text-sm mt-2" style={{ color: "var(--mute)" }}>Langganan telah tamat: baca sahaja.</p>}

        {canApprove && (
          <form action={approveVoucher.bind(null, slug, id)} className="grid gap-3 mt-4" style={{ maxWidth: 520 }}>
            <label className="field">Catatan kelulusan (pilihan)<input className="input" name="note" maxLength={300} /></label>
            <SubmitButton pendingText="Meluluskan…">Luluskan sebagai {isChair && !pp ? "Pegawai Pengawal" : "Bendahari"}</SubmitButton>
          </form>
        )}
        {canReject && (
          <details className="mt-3"><summary className="text-sm font-bold cursor-pointer" style={{ color: "var(--red)" }}>Tolak baucar</summary>
            <form action={rejectVoucher.bind(null, slug, id)} className="grid gap-3 mt-3" style={{ maxWidth: 520 }}>
              <label className="field">Sebab penolakan<input className="input" name="reason" required minLength={5} maxLength={300} /></label>
              <SubmitButton className="btn" pendingText="…">Tolak</SubmitButton>
            </form></details>
        )}
        {canPay && (
          <form action={payVoucher.bind(null, slug, id)} className="form-grid mt-4" style={{ alignItems: "end" }}>
            <label className="field">Tarikh bayaran<input className="input" type="date" name="date" defaultValue={todayMY()} min={v.voucher_date} max={todayMY()} required /></label>
            <label className="field">{v.method === "cek" ? "Nombor cek" : "No. rujukan EFT / transaksi"}<input className="input" name="ref" maxLength={80} required={v.method === "cek"} /></label>
            <SubmitButton pendingText="Merekod…">Rekod bayaran {rm2(v.amount)}</SubmitButton>
          </form>
        )}
      </section>

      <article className="inv mt-4">
        <div className="flex justify-between gap-3 flex-wrap" style={{ fontSize: 12, color: "var(--mute)" }}><span>{org.name}</span><b>BR-KMS 007</b></div>
        <h1 style={{ textAlign: "center", fontSize: 26, margin: "10px 0 18px" }}>Baucar Bayaran</h1>
        {["ditolak", "dibatalkan"].includes(v.status) && <div style={{ textAlign: "center", marginBottom: 14 }}><span className="inv-stamp" style={{ color: "#B3261E" }}>{v.status === "ditolak" ? "DITOLAK" : "DIBATALKAN"}</span></div>}
        <dl className="inv-meta" style={{ gridTemplateColumns: "auto 1fr", marginBottom: 18 }}>
          <dt>No. baucar</dt><dd style={{ textAlign: "left" }}>{v.voucher_no}</dd>
          <dt>Tarikh</dt><dd style={{ textAlign: "left" }}>{tarikhPendek(v.voucher_date)}</dd>
        </dl>
        <table><tbody>
          <tr><td style={{ width: "34%", color: "var(--mute)" }}>Dibayar kepada</td><td><b>{v.payee}</b>{v.payee_ref && <><br /><small style={{ color: "var(--mute)" }}>{v.payee_ref}</small></>}</td></tr>
          <tr><td style={{ color: "var(--mute)" }}>Butiran</td><td>{v.description}<br /><small style={{ color: "var(--mute)" }}>{VCAT_LABEL[v.category]}{v.invoice_ref ? ` · Invois ${v.invoice_ref}` : ""}</small></td></tr>
          <tr><td style={{ color: "var(--mute)" }}>Ringgit Malaysia</td><td>{ringgitDalamPerkataan(v.amount)}</td></tr>
          <tr><td style={{ color: "var(--mute)" }}>Cara bayaran</td><td>{VMETHOD_LABEL[v.method]}{bank ? ` · ${bank.bank_name} ${mask(bank.account_no)}` : ""}{v.payment_ref ? ` · ${v.method === "cek" ? "No. cek" : "Rujukan"} ${v.payment_ref}` : ""}</td></tr>
          {v.meeting_ref && <tr><td style={{ color: "var(--mute)" }}>Kelulusan mesyuarat</td><td>{v.meeting_ref}</td></tr>}
          {v.jatums_ref && <tr><td style={{ color: "var(--mute)" }}>Kelulusan JATUMS</td><td>{v.jatums_ref}</td></tr>}
          <tr className="inv-total"><td style={{ fontSize: 18 }}>Jumlah</td><td style={{ fontSize: 22 }}>{rm2(v.amount)}</td></tr>
        </tbody></table>
        <div className="kt-sign" style={{ gridTemplateColumns: `repeat(${v.tier === 2 ? 4 : 3}, 1fr)` }}>
          <div><div className="kt-line" /><b>{name(v.prepared_by)}</b><small>Disediakan oleh (Bendahari)</small><small>{tarikhPendek(v.created_at?.slice(0, 10))}</small></div>
          <div><div className="kt-line" /><b>{pp ? name(pp.approver_id) : ""}</b><small>Diluluskan oleh (Pegawai Pengawal)</small><small>{pp ? tarikhPendek(pp.created_at.slice(0, 10)) : ""}</small></div>
          {v.tier === 2 && <div><div className="kt-line" /><b>{bd ? name(bd.approver_id) : preparerIsTreasurer ? name(v.prepared_by) : ""}</b><small>Bendahari</small><small>{bd ? tarikhPendek(bd.created_at.slice(0, 10)) : ""}</small></div>}
          <div><div className="kt-line" /><b>{name(v.paid_by)}</b><small>Bayaran direkod</small><small>{v.paid_on ? tarikhPendek(v.paid_on) : ""}</small></div>
        </div>
        {v.status === "dibatalkan" && <p className="inv-pay" style={{ marginTop: 18 }}>Dibatalkan: {v.cancel_reason}</p>}
        <p className="inv-foot">Disediakan dan diluluskan melalui IMARIX. Setiap kelulusan direkod dalam log audit.</p>
      </article>

      {canCancel && (
        <details className="card no-print mt-4">
          <summary className="font-bold cursor-pointer" style={{ color: "var(--red)" }}>Batalkan baucar ini</summary>
          <p className="text-sm my-3" style={{ color: "var(--mute)" }}>Rekod tidak dipadam.{v.status === "dibayar" ? " Bayaran akan dibalikkan dalam lejar (contoh: cek tidak ditunaikan)." : ""}</p>
          <form action={cancelVoucher.bind(null, slug, id)} className="grid gap-3" style={{ maxWidth: 480 }}>
            <label className="field">Sebab pembatalan<input className="input" name="reason" required minLength={5} maxLength={300} /></label>
            <SubmitButton className="btn" pendingText="Membatalkan…">Batalkan baucar</SubmitButton>
          </form>
        </details>
      )}
    </>
  );
}
