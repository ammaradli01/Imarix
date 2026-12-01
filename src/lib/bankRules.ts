/** Cadangan kategori bagi baris penyata bank yang belum ada dalam IMARIX (berasaskan kata kunci). */
const OUT: [RegExp, string][] = [
  [/\b(tnb|tenaga nasional)\b/i, "utiliti"], [/(air selangor|syabas|pengurusan air|\bsaj\b|\bpba\b|\bsains\b)/i, "utiliti"],
  [/\b(iwk|indah water)\b/i, "utiliti"], [/\b(tm|unifi|telekom|maxis|celcom|digi|time dotcom|astro)\b/i, "utiliti"],
  [/(caj|charge|fee|stamp|duti setem|cukai|service)/i, "pejabat"], [/(takaful|insuran)/i, "pejabat"],
  [/(gaji|elaun|allowance|imam|bilal|siak|penceramah|honorarium|saguhati)/i, "emolumen"],
  [/(baiki|repair|maintenance|selenggara|kontraktor|renovat)/i, "selenggara"],
];
const IN: [RegExp, string][] = [
  [/(hibah|profit|dividen|dividend)/i, "hibah"], [/(sewa|rental|rent)/i, "sewa"],
  [/(deposit)/i, "deposit"], [/(derma|sumbangan|donation|sadaqah|sedekah|infaq|wakaf|duitnow|ibg|giro|transfer|trf|fpx|jompay)/i, "harian"],
];

export function suggestCategory(desc: string, direction: "in" | "out"): string {
  for (const [re, k] of direction === "out" ? OUT : IN) if (re.test(desc)) return k;
  return direction === "out" ? "pelbagai" : "lain";
}

/** Sorok nombor akaun / kad (6+ digit) sebelum dihantar kepada AI atau disimpan sebagai cadangan. */
export const maskDigits = (s: string) => s.replace(/\d{6,}/g, (m) => "*".repeat(m.length - 4) + m.slice(-4));
