"use client";
import { useState } from "react";
import { parseCSV, parseDate, parseAmount, findCol } from "@/lib/csv";
import { rm2, RECEIPT_CATEGORIES, VOUCHER_CATEGORIES } from "@/lib/finance";
import { SubmitButton } from "@/components/SubmitButton";

const IN = new Set(["jumaat", ...RECEIPT_CATEGORIES.map((c) => c.key)]);
const OUT = new Set(VOUCHER_CATEGORIES.map((c) => c.key));
type Row = { date: string; ref: string; desc: string; category: string; direction: "masuk" | "keluar"; amount: number; account: string };

export function ImportForm({ action, banks, minDate }: { action: (p: string) => void; banks: { id: string; label: string }[]; minDate: string }) {
  const [rows, setRows] = useState<Row[]>([]); const [errs, setErrs] = useState<string[]>([]);
  const [bank, setBank] = useState(banks[0]?.id ?? "");

  async function onFile(f?: File) {
    if (!f) return;
    const r = parseCSV(await f.text()); const h = r[0] ?? [];
    const c = { d: findCol(h, /tarikh|date/), r: findCol(h, /rujukan|ref/), b: findCol(h, /butiran|keterangan|desc/), k: findCol(h, /kategori|category/), a: findCol(h, /arah|jenis|direction/), m: findCol(h, /amaun|amount|jumlah/), ac: findCol(h, /akaun|account/) };
    const out: Row[] = [], e: string[] = [];
    r.slice(1).forEach((x, i) => {
      if (x.every((v) => !v.trim())) return;
      const n = i + 2, date = parseDate(x[c.d] ?? ""), amt = parseAmount(x[c.m] ?? "");
      const dir = /^k|keluar|bayar|out/i.test((x[c.a] ?? "").trim()) ? "keluar" : /^m|masuk|terima|in/i.test((x[c.a] ?? "").trim()) ? "masuk" : null;
      const cat = (x[c.k] ?? "").trim().toLowerCase();
      const acct = /bank/i.test(x[c.ac] ?? "") ? "bank" : "tunai";
      if (!date) return e.push(`Baris ${n}: tarikh tidak sah`);
      if (date < minDate) return e.push(`Baris ${n}: tarikh sebelum baki awal (${minDate})`);
      if (!dir) return e.push(`Baris ${n}: arah mesti "masuk" atau "keluar"`);
      if (!amt || amt <= 0) return e.push(`Baris ${n}: amaun tidak sah`);
      if (!(dir === "masuk" ? IN : OUT).has(cat)) return e.push(`Baris ${n}: kategori "${cat}" tidak dikenali untuk ${dir}`);
      if (!(x[c.b] ?? "").trim()) return e.push(`Baris ${n}: butiran kosong`);
      out.push({ date, ref: (x[c.r] ?? "").trim().slice(0, 60), desc: (x[c.b] ?? "").trim().slice(0, 280), category: cat, direction: dir, amount: Math.round(amt * 100) / 100, account: acct });
    });
    setRows(out); setErrs(e);
  }
  const tin = rows.filter((r) => r.direction === "masuk").reduce((a, r) => a + r.amount, 0), tout = rows.filter((r) => r.direction === "keluar").reduce((a, r) => a + r.amount, 0);
  const needBank = rows.some((r) => r.account === "bank");

  return (
    <div className="grid gap-4">
      <label className="field" style={{ maxWidth: 420 }}>Fail CSV<input className="input" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} /></label>
      {errs.length > 0 && <div className="alert alert-err"><b>{errs.length} baris perlu dibetulkan</b> (baris lain masih boleh diimport):<ul style={{ margin: "6px 0 0 18px" }}>{errs.slice(0, 12).map((x) => <li key={x}>{x}</li>)}</ul></div>}
      {rows.length > 0 && <>
        <p className="text-sm"><b>{rows.length}</b> transaksi sedia diimport. Masuk {rm2(tin)}, keluar {rm2(tout)}.</p>
        <div className="overflow-x-auto" style={{ maxHeight: 280 }}><table className="t"><thead><tr><th>Tarikh</th><th>Ruj.</th><th>Butiran</th><th>Kategori</th><th>Akaun</th><th style={{ textAlign: "right" }}>Masuk</th><th style={{ textAlign: "right" }}>Keluar</th></tr></thead>
          <tbody>{rows.slice(0, 50).map((r, i) => <tr key={i}><td>{r.date}</td><td>{r.ref}</td><td>{r.desc}</td><td>{r.category}</td><td>{r.account}</td><td style={{ textAlign: "right" }}>{r.direction === "masuk" ? rm2(r.amount) : ""}</td><td style={{ textAlign: "right" }}>{r.direction === "keluar" ? rm2(r.amount) : ""}</td></tr>)}</tbody></table></div>
        {needBank && (banks.length ? <label className="field" style={{ maxWidth: 420 }}>Baris &quot;bank&quot; masuk ke akaun<select className="input" value={bank} onChange={(e) => setBank(e.target.value)}>{banks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label>
          : <p className="alert alert-err">Ada baris &quot;bank&quot; tetapi tiada akaun bank. Tambah akaun bank di Profil dahulu.</p>)}
        <form action={() => action(JSON.stringify(rows.map((r) => ({ ...r, account: r.account === "bank" ? bank : "tunai" }))))}>
          <SubmitButton pendingText="Mengimport…">Import {rows.length} transaksi</SubmitButton>
        </form>
        <small style={{ color: "var(--mute)" }}>Rekod import dipos terus ke lejar dan tidak boleh dipadam; jika tersilap, rekod pembalikan dibuat. Semak pratonton dengan teliti.</small>
      </>}
    </div>
  );
}
