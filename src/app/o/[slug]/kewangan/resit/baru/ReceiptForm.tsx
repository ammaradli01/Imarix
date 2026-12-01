"use client";
import { useState } from "react";
import { METHODS, RECEIPT_CATEGORIES, rm2 } from "@/lib/finance";
import { ringgitDalamPerkataan } from "@/lib/words";
import { SubmitButton } from "@/components/SubmitButton";

type Bank = { id: string; label: string };

export function ReceiptForm({ action, today, banks, pre = {} }: { action: (fd: FormData) => void; today: string; pre?: Record<string, string | undefined>; banks: Bank[] }) {
  const [method, setMethod] = useState(pre.method ?? "tunai");
  const [amount, setAmount] = useState(pre.amount ?? "");
  const amt = Number(amount.replace(/,/g, ""));
  const ok = /^\d{1,8}(\.\d{1,2})?$/.test(amount.replace(/,/g, "")) && amt > 0;
  return (
    <form action={action} className="grid gap-5">
      <section className="card">
        <h2 className="card-title">Diterima daripada</h2>
        <div className="form-grid">
          <label className="field">Nama pembayar<input className="input" name="from" defaultValue={pre.from} required minLength={2} maxLength={150} autoComplete="off" /></label>
          <label className="field">Telefon / emel (pilihan)<input className="input" name="contact" maxLength={120} autoComplete="off" /></label>
          <label className="field">Tarikh<input className="input" type="date" name="date" defaultValue={pre.date ?? today} max={today} required /></label>
        </div>
      </section>
      <section className="card">
        <h2 className="card-title">Butiran terimaan</h2>
        <div className="form-grid">
          <label className="field">Kategori<select className="input" name="category" defaultValue={pre.category ?? "harian"}>{RECEIPT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
          <label className="field">Amaun (RM)<input className="input" name="amount" inputMode="decimal" required placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontSize: 18, fontWeight: 700 }} /></label>
        </div>
        {ok && <p className="text-sm mt-2" style={{ color: "var(--pri2)" }}><b>{rm2(amt)}</b> · {ringgitDalamPerkataan(amt)}</p>}
        <label className="field mt-4">Tujuan bayaran<input className="input" name="desc" defaultValue={pre.desc} required minLength={2} maxLength={300} placeholder="cth. Derma pembangunan, sewa dewan 12 Disember" /></label>
      </section>
      <section className="card">
        <h2 className="card-title">Cara bayaran</h2>
        <div className="flex flex-wrap gap-2 mb-4" role="radiogroup">
          {METHODS.map((m) => (
            <label key={m.key} className={`btn btn-sm${method === m.key ? " btn-pri" : ""}`} style={{ cursor: "pointer" }}>
              <input type="radio" name="method" value={m.key} checked={method === m.key} onChange={() => setMethod(m.key)} style={{ position: "absolute", opacity: 0, pointerEvents: "none" }} />{m.label}
            </label>
          ))}
        </div>
        {method === "tunai" ? <p className="text-sm" style={{ color: "var(--mute)" }}>Wang tunai masuk ke Tunai di tangan dan perlu dibankkan kemudian.</p> : (
          <div className="form-grid">
            {banks.length === 0 ? <p className="text-sm" style={{ color: "var(--red)" }}>Tiada akaun bank. Tambah akaun bank masjid di Profil dahulu.</p> :
              <label className="field">Akaun bank penerima<select className="input" name="bank" defaultValue={pre.bank} required>{banks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label>}
            <label className="field">{method === "cek" ? "Nombor cek" : "No. rujukan (pilihan)"}<input className="input" name="ref" maxLength={80} required={method === "cek"} /></label>
          </div>
        )}
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Mengeluarkan…">Keluarkan resit {ok ? rm2(amt) : ""}</SubmitButton>
        <small style={{ color: "var(--mute)" }}>Resit tidak boleh diubah selepas dikeluarkan. Jika tersilap, batalkan dan keluarkan semula.</small>
      </div>
    </form>
  );
}
