/** Tukar amaun kepada perkataan Bahasa Melayu untuk resit, cth. 1250.50 → "Seribu dua ratus lima puluh ringgit dan lima puluh sen sahaja". */
const SATU = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "lapan", "sembilan"];

function bawahSeribu(n: number): string {
  const r = Math.floor(n / 100), p = Math.floor((n % 100) / 10), s = n % 10, out: string[] = [];
  if (r) out.push(r === 1 ? "seratus" : `${SATU[r]} ratus`);
  if (p === 1) out.push(s === 0 ? "sepuluh" : s === 1 ? "sebelas" : `${SATU[s]} belas`);
  else { if (p) out.push(`${SATU[p]} puluh`); if (s) out.push(SATU[s]); }
  return out.join(" ");
}

function nombor(n: number): string {
  if (n === 0) return "kosong";
  const units: [number, string][] = [[1_000_000_000, "bilion"], [1_000_000, "juta"], [1000, "ribu"]];
  const out: string[] = [];
  for (const [v, w] of units) {
    const q = Math.floor(n / v);
    if (q) { out.push(q === 1 && v === 1000 ? "seribu" : `${bawahSeribu(q)} ${w}`); n %= v; }
  }
  if (n) out.push(bawahSeribu(n));
  return out.join(" ");
}

export function ringgitDalamPerkataan(amount: number | string): string {
  const sen = Math.round(Number(amount) * 100);
  const rm = Math.floor(sen / 100), c = sen % 100;
  let t = rm ? `${nombor(rm)} ringgit` : "";
  if (c) t += `${t ? " dan " : ""}${nombor(c)} sen`;
  if (!t) t = "kosong ringgit";
  t += " sahaja";
  return t.charAt(0).toUpperCase() + t.slice(1);
}
