/** Penghurai CSV ringkas (tanda petikan, koma/semikolon/tab) dan penukar tarikh/amaun format bank Malaysia. */
export function parseCSV(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const first = t.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const delim = [",", ";", "\t"].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = []; let row: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur.trim()); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cur.trim()); cur = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur.trim()); if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, ogo: 8, ogos: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dis: 12 };

/** Tukar "05/11/2026", "5-11-26", "2026-11-05", "05 Nov 2026" kepada "2026-11-05". Null jika tidak sah. */
export function parseDate(s: string): string | null {
  const v = s.trim(); let y: number, m: number, d: number;
  let r = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (r) { y = +r[1]; m = +r[2]; d = +r[3]; }
  else if ((r = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) { d = +r[1]; m = +r[2]; y = +r[3]; if (y < 100) y += 2000; }
  else if ((r = v.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,4})[a-z]*[\s-]+(\d{2,4})/))) { d = +r[1]; m = MON[r[2].toLowerCase()] ?? 0; y = +r[3]; if (y < 100) y += 2000; }
  else return null;
  if (!m || m > 12 || !d || d > 31 || y < 1990 || y > 2100) return null;
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isNaN(Date.parse(iso)) ? null : iso;
}

/** Tukar "1,234.56", "(12.00)", "-12", "RM 50", "12.00 DR" kepada nombor. Kosong → 0. Null jika tidak sah. */
export function parseAmount(s: string): number | null {
  let v = (s ?? "").trim().toUpperCase();
  if (!v || v === "-") return 0;
  let neg = false;
  if (/^\(.*\)$/.test(v)) { neg = true; v = v.slice(1, -1); }
  if (/\bDR\b/.test(v)) neg = true;
  v = v.replace(/RM|MYR|CR|DR|\s/g, "").replace(/,/g, "");
  if (v.startsWith("-")) { neg = true; v = v.slice(1); }
  if (v.endsWith("-")) { neg = true; v = v.slice(0, -1); }
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  const n = Math.round(Number(v) * 100) / 100;
  return neg ? -n : n;
}

/** Cari lajur berdasarkan kata kunci tajuk. */
export function findCol(header: string[], keys: RegExp): number {
  return header.findIndex((h) => keys.test(h.toLowerCase()));
}
