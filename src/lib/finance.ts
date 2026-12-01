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

/** Kategori perbelanjaan pada baucar (sama dengan app.voucher_categories). */
export const VOUCHER_CATEGORIES = [
  { key: "utiliti", label: "Utiliti (elektrik, air, telefon, internet)" },
  { key: "pejabat", label: "Pengurusan pejabat dan perkhidmatan" },
  { key: "emolumen", label: "Elaun dan emolumen (imam, bilal, siak, penceramah)" },
  { key: "keraian", label: "Kebajikan dan keraian" },
  { key: "selenggara", label: "Pembangunan dan penyelenggaraan" },
  { key: "dakwah", label: "Dakwah dan pengimarahan" },
  { key: "sosial", label: "Khidmat sosial dan kemasyarakatan" },
  { key: "aset", label: "Pembelian aset (≥ RM2,000 setiap unit)" },
  { key: "ekonomi", label: "Penjanaan ekonomi" },
  { key: "khas_belanja", label: "Perbelanjaan khas (dana amanah)" },
  { key: "deposit", label: "Pemulangan deposit" },
  { key: "pelbagai", label: "Pelbagai" },
] as const;
export const VCAT_LABEL: Record<string, string> = Object.fromEntries(VOUCHER_CATEGORIES.map((k) => [k.key, k.label]));
export const VMETHODS = [{ key: "pindahan", label: "Pindahan bank (EFT)" }, { key: "cek", label: "Cek berpalang" }, { key: "online", label: "Bayaran dalam talian (JomPAY / FPX)" }] as const;
export const VMETHOD_LABEL: Record<string, string> = Object.fromEntries(VMETHODS.map((k) => [k.key, k.label]));

/** Had kuasa melulus (8.1.1). Mesti sama dengan app.voucher_tier. */
export function voucherTier(amount: number) {
  return amount <= 5000 ? 1 : amount <= 50000 ? 2 : amount <= 500000 ? 3 : 4;
}
export const TIER_TEXT: Record<number, string> = {
  1: "Sehingga RM5,000: lulus Pegawai Pengawal (Nazir/Pengerusi)",
  2: "RM5,000.01 – RM50,000: lulus Pegawai Pengawal dan Bendahari",
  3: "RM50,000.01 – RM500,000: kelulusan Mesyuarat Jawatankuasa (rujukan minit) dan Pegawai Pengawal",
  4: "Melebihi RM500,000: kelulusan JATUMS (rujukan) dan Pegawai Pengawal",
};
/** Kaedah perolehan (15) — panduan untuk pembelian barang/perkhidmatan. */
export function procurementHint(amount: number) {
  return amount <= 3000 ? "Lantikan Terus (sehingga RM3,000)"
    : amount <= 50000 ? "Pembelian Terus (RM3,000 – RM50,000): kajian pasaran dan kelulusan JK Kecil"
    : amount <= 500000 ? "Sebut Harga (≥3 pembekal, iklan 7 hari)"
    : "Tender (≥5 pembekal, iklan 14 hari)";
}

export const VSTATUS: Record<string, [string, string]> = {
  menunggu: ["Menunggu kelulusan", "badge badge-m"], diluluskan: ["Lulus, belum dibayar", "badge"], dibayar: ["Dibayar", "badge"],
  ditolak: ["Ditolak", "badge badge-n"], dibatalkan: ["Dibatalkan", "badge badge-n"],
};


/** Kepala laporan (selaras dengan lajur br002/br019 dalam carta akaun). */
export const HT2 = [["am", "Sumbangan am"], ["khas", "Sumbangan khas"], ["sewa", "Hasil sewaan / penjanaan ekonomi"], ["labur", "Pelaburan"], ["deposit", "Deposit"], ["hibah", "Hibah bank"], ["lain", "Lain-lain terimaan"]] as const;
export const HP2 = [["pentadbiran", "Perkhidmatan dan pentadbiran"], ["pembangunan", "Pembangunan dan penyelenggaraan"], ["dakwah", "Dakwah dan pengimarahan"], ["sosial", "Khidmat sosial dan kemasyarakatan"], ["ekonomi", "Penjanaan ekonomi"], ["pelbagai", "Pelbagai"]] as const;
export const HT9 = [["am", "Sumbangan Am", 4], ["khas", "Sumbangan Khas (Amanah)", 5], ["sewa", "Hasil Sewaan / Penjanaan Ekonomi", 6], ["elaun", "Terimaan Sumbangan Elaun", 7], ["labur", "Hibah Pelaburan", 8], ["deposit", "Deposit Diterima", 9], ["hibah", "Hibah Bank", ""], ["lain", "Lain-Lain Terimaan", 10]] as const;
export const HP9 = [["pentadbiran", "Pentadbiran", 11], ["sdm", "Pengurusan Sumber Manusia", 12], ["pembangunan", "Pembangunan Dan Penyelenggaraan", 13], ["dakwah", "Dakwah Dan Pengimarahan", 14], ["sosial", "Khidmat Sosial Dan Kemasyarakatan", 15], ["aset", "Pembelian Aset", 16], ["khas", "Perbelanjaan Khas (Amanah)", 5], ["pelbagai", "Pelbagai", ""]] as const;
export const BULAN = ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai", "Ogos", "September", "Oktober", "November", "Disember"];
