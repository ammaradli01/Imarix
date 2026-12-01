"use client";
import { useState } from "react";
import { VOUCHER_CATEGORIES, VMETHODS, TIER_TEXT, rm2, voucherTier, procurementHint } from "@/lib/finance";
import { ringgitDalamPerkataan } from "@/lib/words";
import { SubmitButton } from "@/components/SubmitButton";

export function VoucherForm({ action, today, banks, pre = {} }: { action: (fd: FormData) => void; today: string; pre?: Record<string, string | undefined>; banks: { id: string; label: string }[] }) {
  const [amount, setAmount] = useState(pre.amount ?? "");
  const [method, setMethod] = useState(pre.method ?? "pindahan");
  const amt = Number(amount.replace(/,/g, ""));
  const ok = /^\d{1,9}(\.\d{1,2})?$/.test(amount.replace(/,/g, "")) && amt > 0;
  const tier = ok ? voucherTier(amt) : 0;
  return (
    <form action={action} className="grid gap-5">
      <section className="card">
        <h2 className="card-title">Penerima bayaran</h2>
        <div className="form-grid">
          <label className="field">Nama penerima / pembekal<input className="input" name="payee" defaultValue={pre.payee} required minLength={2} maxLength={150} autoComplete="off" /></label>
          <label className="field">No. akaun bank / SSM penerima (pilihan)<input className="input" name="payeeRef" maxLength={120} autoComplete="off" /></label>
          <label className="field">Tarikh baucar<input className="input" type="date" name="date" defaultValue={pre.date ?? today} max={today} required /></label>
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">Butiran perbelanjaan</h2>
        <p className="text-sm mb-3" style={{ color: "var(--mute)" }}>Satu baucar untuk satu jenis perbelanjaan (7.3.7).</p>
        <div className="form-grid">
          <label className="field">Kategori<select className="input" name="category" defaultValue={pre.category ?? "utiliti"}>{VOUCHER_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
          <label className="field">Amaun (RM)<input className="input" name="amount" inputMode="decimal" required placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontSize: 18, fontWeight: 700 }} /></label>
          <label className="field">No. invois / bil (pilihan)<input className="input" name="invoice" maxLength={120} /></label>
        </div>
        {ok && <p className="text-sm mt-2" style={{ color: "var(--pri2)" }}><b>{rm2(amt)}</b> · {ringgitDalamPerkataan(amt)}</p>}
        <label className="field mt-4">Butiran bayaran<textarea className="input" name="desc" defaultValue={pre.desc} required minLength={2} maxLength={400} rows={2} placeholder="cth. Bil elektrik bulan November 2026" /></label>
      </section>

      {ok && (
        <section className="card" style={{ borderColor: tier >= 3 ? "var(--amb)" : "var(--line)" }}>
          <h2 className="card-title">Kelulusan diperlukan</h2>
          <p className="text-sm"><b>{TIER_TEXT[tier]}</b></p>
          <p className="text-xs mt-1" style={{ color: "var(--mute)" }}>Kaedah perolehan (jika pembelian barang/perkhidmatan): {procurementHint(amt)}.</p>
          {tier >= 3 && (
            <div className="form-grid mt-3">
              <label className="field">Rujukan minit Mesyuarat Jawatankuasa<input className="input" name="meeting" required minLength={3} maxLength={120} placeholder="cth. MJK Bil. 4/2026, perkara 3" /></label>
              {tier === 4 && <label className="field">Rujukan kelulusan JATUMS<input className="input" name="jatums" required minLength={3} maxLength={120} /></label>}
            </div>
          )}
        </section>
      )}

      <section className="card">
        <h2 className="card-title">Cara bayaran</h2>
        <p className="text-sm mb-3" style={{ color: "var(--mute)" }}>Bayaran melalui cek berpalang atau EFT sahaja. Tunai hanya daripada Panjar Wang Runcit (7.2.1).</p>
        <div className="flex flex-wrap gap-2 mb-4">
          {VMETHODS.map((m) => (
            <label key={m.key} className={`btn btn-sm${method === m.key ? " btn-pri" : ""}`} style={{ cursor: "pointer" }}>
              <input type="radio" name="method" value={m.key} checked={method === m.key} onChange={() => setMethod(m.key)} style={{ position: "absolute", opacity: 0, pointerEvents: "none" }} />{m.label}
            </label>
          ))}
        </div>
        {banks.length === 0 ? <p className="text-sm" style={{ color: "var(--red)" }}>Tiada akaun bank. Tambah akaun bank masjid di Profil dahulu.</p> :
          <label className="field" style={{ maxWidth: 420 }}>Dibayar daripada akaun<select className="input" name="bank" defaultValue={pre.bank} required>{banks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label>}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Menghantar…">Sediakan dan hantar untuk kelulusan</SubmitButton>
        <small style={{ color: "var(--mute)" }}>Anda tidak boleh meluluskan baucar yang anda sediakan.</small>
      </div>
    </form>
  );
}
