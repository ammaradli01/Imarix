/** Kewangan: jenis kutipan, denominasi dan peraturan bank-in (Garis Panduan 2023). */
export const KINDS = [
  { key: "jumaat", label: "Kutipan Jumaat" },
  { key: "harian", label: "Derma am / kutipan harian" },
  { key: "raya", label: "Kutipan Hari Raya" },
  { key: "tahlil", label: "Tahlil dan doa selamat" },
  { key: "aktiviti", label: "Aktiviti dan pengimarahan" },
  { key: "khas", label: "Sumbangan khas (amanah)" },
] as const;
export type Kind = (typeof KINDS)[number]["key"];
export const KIND_LABEL: Record<string, string> = Object.fromEntries(KINDS.map((k) => [k.key, k.label]));

/** Kunci mesti sama dengan app.denom_total di pangkalan data. */
export const DENOMS = [
  { key: "100", value: 100, label: "RM100" }, { key: "50", value: 50, label: "RM50" }, { key: "20", value: 20, label: "RM20" },
  { key: "10", value: 10, label: "RM10" }, { key: "5", value: 5, label: "RM5" }, { key: "1", value: 1, label: "RM1" },
  { key: "0.50", value: 0.5, label: "50 sen" }, { key: "0.20", value: 0.2, label: "20 sen" }, { key: "0.10", value: 0.1, label: "10 sen" },
  { key: "0.05", value: 0.05, label: "5 sen" },
] as const;

export const BANK_IN_LIMIT_CASH = 1000;

/** Format RM dengan 2 tempat perpuluhan. */
export const rm2 = (n: number | string | null | undefined) =>
  "RM" + Number(n ?? 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Hari bekerja berikutnya (Isnin–Jumaat). Cuti umum belum diambil kira. */
export function nextWorkingDay(isoDate: string) {
  const d = new Date(isoDate + "T00:00:00+08:00");
  do { d.setUTCDate(d.getUTCDate() + 1); } while ([0, 6].includes(new Date(d.getTime() + 8 * 3600_000).getUTCDay()));
  return new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

export const todayMY = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

/** Kutipan tunai > RM1,000 yang belum dibankkan selepas hari bekerja berikutnya. */
export function isBankInOverdue(c: { status: string; total: number | string; collection_date: string }) {
  return c.status === "direkod" && Number(c.total) > BANK_IN_LIMIT_CASH && todayMY() > nextWorkingDay(c.collection_date);
}

export const tarikhPendek = (d: string | null | undefined) =>
  d ? new Date(d + (d.length === 10 ? "T00:00:00+08:00" : "")).toLocaleDateString("ms-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" }) : "—";

/** Kategori terimaan pada resit (sama dengan app.receipt_categories). */
export const RECEIPT_CATEGORIES = [
  { key: "harian", label: "Derma am" },
  { key: "korporat", label: "Sumbangan agensi / korporat" },
  { key: "khas", label: "Sumbangan khas (amanah)" },
  { key: "sewa", label: "Hasil sewaan / penjanaan ekonomi" },
  { key: "tahlil", label: "Tahlil dan doa selamat" },
  { key: "aktiviti", label: "Aktiviti dan pengimarahan" },
  { key: "raya", label: "Kutipan Hari Raya" },
  { key: "elaun", label: "Terimaan sumbangan elaun" },
  { key: "labur", label: "Hibah pelaburan" },
  { key: "hibah", label: "Hibah bank" },
  { key: "deposit", label: "Deposit diterima" },
  { key: "lain", label: "Lain-lain terimaan" },
] as const;
export const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(RECEIPT_CATEGORIES.map((k) => [k.key, k.label]));

export const METHODS = [
  { key: "tunai", label: "Tunai" }, { key: "pindahan", label: "Pindahan bank" }, { key: "duitnow", label: "DuitNow / QR" },
  { key: "cek", label: "Cek" }, { key: "fpx", label: "FPX" }, { key: "kad", label: "Kad debit / kredit" },
] as const;
export const METHOD_LABEL: Record<string, string> = Object.fromEntries(METHODS.map((k) => [k.key, k.label]));
