"use client";
import { useState } from "react";
import { parseCSV, parseDate, parseAmount, findCol } from "@/lib/csv";
import { rm2 } from "@/lib/finance";
import { SubmitButton } from "@/components/SubmitButton";

type Line = { date: string; desc: string; in: number; out: number };

export function StatementUpload({ action, banks }: { action: (payload: string) => void; banks: { id: string; label: string }[] }) {
  const [rows, setRows] = useState<string[][]>([]);
  const [file, setFile] = useState("");
  const [map, setMap] = useState({ date: -1, desc: -1, in: -1, out: -1, amt: -1, bal: -1, hdr: 0 });
  const [err, setErr] = useState("");

  async function onFile(f: File | undefined) {
    setErr(""); if (!f) return;
    if (!/\.csv$/i.test(f.name)) { setErr("Sila muat naik fail CSV. Kebanyakan perbankan internet membenarkan muat turun penyata sebagai CSV (atau simpan Excel sebagai CSV)."); return; }
    if (f.size > 2_000_000) { setErr("Fail terlalu besar (maksimum 2 MB)."); return; }
    const r = parseCSV(await f.text());
    const hdr = Math.max(0, r.findIndex((row) => row.some((c) => /tarikh|date/i.test(c))));
    const h = r[hdr] ?? [];
    setMap({
      hdr,
      date: findCol(h, /tarikh|date/), desc: findCol(h, /keterangan|butiran|description|transaction|particular|details|rujukan/),
      in: findCol(h, /kredit|credit|deposit|masuk|cr\b/), out: findCol(h, /debit|withdraw|keluar|dr\b/),
      amt: findCol(h, /^amaun|^amount/), bal: findCol(h, /baki|balance/),
    });
    setRows(r); setFile(f.name);
  }

  const lines: (Line & { bal: number | null })[] = []; const bad: number[] = [];
  rows.slice(map.hdr + 1).forEach((r, i) => {
    const d = map.date >= 0 ? parseDate(r[map.date] ?? "") : null;
    let inn = 0, out = 0;
    if (map.amt >= 0) { const a = parseAmount(r[map.amt] ?? ""); if (a === null) { bad.push(i); return; } if (a > 0) inn = a; else out = -a; }
    else { const a = parseAmount(r[map.in] ?? ""), b = parseAmount(r[map.out] ?? ""); if (a === null || b === null) { bad.push(i); return; } inn = Math.abs(a ?? 0); out = Math.abs(b ?? 0); }
    if (!d) { if (inn || out) bad.push(i); return; }
    if (!inn && !out) return;
    if (inn && out) { bad.push(i); return; }
    lines.push({ date: d, desc: (r[map.desc] ?? "").slice(0, 300), in: inn, out, bal: map.bal >= 0 ? parseAmount(r[map.bal] ?? "") : null });
  });
  const lastBal = [...lines].reverse().find((l) => l.bal !== null)?.bal ?? null;
  const periodEnd = lines.length ? lines.map((l) => l.date).sort().at(-1)! : "";
  const h = rows[map.hdr] ?? [];
  const sel = (k: keyof typeof map, label: string) => (
    <label className="field" style={{ margin: 0 }}>{label}
      <select className="input" value={map[k]} onChange={(e) => setMap({ ...map, [k]: Number(e.target.value) })}>
        <option value={-1}>—</option>{h.map((c, i) => <option key={i} value={i}>{c || `Lajur ${i + 1}`}</option>)}
      </select></label>);

  return (
    <div className="grid gap-4">
      <label className="field" style={{ maxWidth: 420 }}>Fail penyata (CSV)<input className="input" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} /></label>
      {err && <p className="alert alert-err">{err}</p>}
      {rows.length > 0 && (<>
        <div className="form-grid">{sel("date", "Lajur tarikh")}{sel("desc", "Lajur keterangan")}{sel("in", "Lajur kredit (masuk)")}{sel("out", "Lajur debit (keluar)")}{sel("amt", "Atau: satu lajur amaun (+/−)")}{sel("bal", "Lajur baki (pilihan)")}</div>
        <p className="text-sm"><b>{lines.length}</b> transaksi dikenal pasti{bad.length ? `, ${bad.length} baris diabaikan kerana format tidak dikenali` : ""}. Masuk {rm2(lines.reduce((a, l) => a + l.in, 0))}, keluar {rm2(lines.reduce((a, l) => a + l.out, 0))}.</p>
        {lines.length > 0 && (
          <div className="overflow-x-auto" style={{ maxHeight: 260 }}><table className="t"><thead><tr><th>Tarikh</th><th>Keterangan</th><th style={{ textAlign: "right" }}>Masuk</th><th style={{ textAlign: "right" }}>Keluar</th></tr></thead>
            <tbody>{lines.slice(0, 8).map((l, i) => <tr key={i}><td>{l.date}</td><td>{l.desc}</td><td style={{ textAlign: "right" }}>{l.in ? rm2(l.in) : ""}</td><td style={{ textAlign: "right" }}>{l.out ? rm2(l.out) : ""}</td></tr>)}</tbody></table></div>
        )}
        <form action={(fd: FormData) => action(JSON.stringify({
          bank: fd.get("bank"), periodEnd: fd.get("periodEnd"), file,
          opening: String(fd.get("opening") ?? "").trim() === "" ? null : Number(String(fd.get("opening")).replace(/,/g, "")),
          closing: Number(String(fd.get("closing") ?? "").replace(/,/g, "")), lines: lines.map((l) => ({ date: l.date, desc: l.desc, in: l.in, out: l.out })),
        }))} className="form-grid" style={{ alignItems: "end" }}>
          <label className="field">Akaun bank<select className="input" name="bank" required>{banks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label>
          <label className="field">Tarikh akhir penyata<input className="input" type="date" name="periodEnd" defaultValue={periodEnd} required /></label>
          <label className="field">Baki awal penyata (pilihan)<input className="input" name="opening" inputMode="decimal" /></label>
          <label className="field">Baki akhir penyata (RM)<input className="input" name="closing" inputMode="decimal" required defaultValue={lastBal ?? ""} /></label>
          <SubmitButton pendingText="Memadankan…" >Muat naik dan padankan</SubmitButton>
        </form>
      </>)}
    </div>
  );
}
