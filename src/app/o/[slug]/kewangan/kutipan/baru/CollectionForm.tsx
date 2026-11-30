"use client";
import { useMemo, useState } from "react";
import { DENOMS, KINDS, rm2, BANK_IN_LIMIT_CASH } from "@/lib/finance";
import { SubmitButton } from "@/components/SubmitButton";

/** Borang kira tabung: jumlah dikira semasa menaip. Pelayan mengira semula sebelum disimpan. */
export function CollectionForm({ action, today }: { action: (fd: FormData) => void; today: string }) {
  const [n, setN] = useState<Record<string, string>>({});
  const total = useMemo(() => DENOMS.reduce((a, d) => a + (Math.max(0, Math.floor(Number(n[d.key] || 0))) * Math.round(d.value * 100)), 0) / 100, [n]);
  return (
    <form action={action} className="grid gap-5">
      <section className="card">
        <h2 className="card-title">Butiran kutipan</h2>
        <div className="form-grid">
          <label className="field">Tarikh<input className="input" type="date" name="date" defaultValue={today} max={today} required /></label>
          <label className="field">Jenis<select className="input" name="kind" defaultValue="jumaat">{KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
          <label className="field">Tabung / sumber (pilihan)<input className="input" name="source" maxLength={120} placeholder="cth. Tabung utama" /></label>
        </div>
      </section>

      <section className="card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 className="card-title" style={{ margin: 0 }}>Kira wang</h2>
          <div className="kt-total" aria-live="polite">{rm2(total)}</div>
        </div>
        <div className="kt-grid">
          {DENOMS.map((d) => {
            const cnt = Math.max(0, Math.floor(Number(n[d.key] || 0)));
            return (
              <label key={d.key} className="kt-row">
                <span className="kt-den">{d.label}</span>
                <span className="kt-x">×</span>
                <input className="input" type="number" inputMode="numeric" min={0} step={1} name={`d_${d.key}`} value={n[d.key] ?? ""} placeholder="0"
                  onChange={(e) => setN({ ...n, [d.key]: e.target.value })} aria-label={`Bilangan ${d.label}`} />
                <span className="kt-sub">{cnt ? rm2(cnt * d.value) : ""}</span>
              </label>
            );
          })}
        </div>
        {total > BANK_IN_LIMIT_CASH && <p className="alert" style={{ background: "var(--ambbg)", color: "var(--amb)", marginTop: 14, marginBottom: 0 }}>Kutipan melebihi RM1,000: perlu dibankkan pada hari yang sama atau hari bekerja berikutnya.</p>}
      </section>

      <section className="card">
        <h2 className="card-title">Pengira (BR-KMS 003)</h2>
        <p className="text-sm mb-3" style={{ color: "var(--mute)" }}>Kutipan mesti dikira oleh sekurang-kurangnya 3 orang. Nama mereka dicetak pada penyata kutipan.</p>
        <div className="form-grid">
          {[1, 2, 3].map((i) => <label key={i} className="field">Pengira {i}<input className="input" name={`c${i}`} required minLength={2} maxLength={80} /></label>)}
        </div>
        <label className="field mt-4">Catatan (pilihan)<textarea className="input" name="note" rows={2} maxLength={500} /></label>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Menyimpan…">Simpan kutipan {total > 0 ? rm2(total) : ""}</SubmitButton>
        <small style={{ color: "var(--mute)" }}>Selepas disimpan, kutipan tidak boleh diubah. Jika tersilap, batalkan dan rekod semula.</small>
      </div>
    </form>
  );
}
