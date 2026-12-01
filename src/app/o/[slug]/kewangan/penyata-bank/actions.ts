"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/org";
import { maskDigits, suggestCategory } from "@/lib/bankRules";

type Line = { date: string; desc: string; in: number; out: number };

/** Cadangan kategori: kata kunci; jika ANTHROPIC_API_KEY ditetapkan, AI memperhalusi baris yang tidak dikenali. */
async function categorize(lines: Line[]): Promise<string[]> {
  const base = lines.map((l) => suggestCategory(l.desc, l.in > 0 ? "in" : "out"));
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return base;
  const unknown = lines.map((l, i) => ({ i, l })).filter(({ i }) => base[i] === "pelbagai" || base[i] === "lain").slice(0, 80);
  if (!unknown.length) return base;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens: 2000,
        messages: [{ role: "user", content:
          "Kategorikan transaksi bank masjid di Malaysia. Kategori wang masuk: harian, khas, sewa, hibah, deposit, lain. " +
          "Kategori wang keluar: utiliti, pejabat, emolumen, keraian, selenggara, dakwah, sosial, aset, ekonomi, pelbagai. " +
          "Balas JSON sahaja: [{\"i\":nombor,\"k\":\"kategori\"}].\n" +
          JSON.stringify(unknown.map(({ i, l }) => ({ i, arah: l.in > 0 ? "masuk" : "keluar", butiran: maskDigits(l.desc).slice(0, 120) }))) }],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return base;
    const j = await res.json();
    const txt: string = j?.content?.[0]?.text ?? "";
    const arr = JSON.parse(txt.slice(txt.indexOf("["), txt.lastIndexOf("]") + 1)) as { i: number; k: string }[];
    const ok = new Set(["harian", "khas", "sewa", "hibah", "deposit", "lain", "utiliti", "pejabat", "emolumen", "keraian", "selenggara", "dakwah", "sosial", "aset", "ekonomi", "pelbagai"]);
    for (const { i, k } of arr) if (Number.isInteger(i) && base[i] !== undefined && ok.has(k)) base[i] = k;
  } catch { /* AI tidak tersedia: guna cadangan kata kunci */ }
  return base;
}

export async function uploadStatement(slug: string, orgId: string, payload: string) {
  const back = `/o/${slug}/kewangan/penyata-bank`;
  let p: { bank: string; periodEnd: string; opening: number | null; closing: number; file: string; lines: Line[] };
  try { p = JSON.parse(payload); } catch { redirect(`${back}?err=${encodeURIComponent("Data penyata tidak sah")}`); }
  const sugg = await categorize(p!.lines);
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("import_bank_statement", {
    p_org: orgId, p_bank_account: p!.bank, p_period_end: p!.periodEnd, p_opening: p!.opening, p_closing: p!.closing, p_file: p!.file,
    p_lines: p!.lines.map((l, i) => ({ date: l.date, desc: l.desc, in: l.in, out: l.out, suggested: sugg[i] })),
  });
  if (error) redirect(`${back}?err=${encodeURIComponent(friendlyError(error))}`);
  revalidatePath(back);
  redirect(`${back}/${id}?ok=${encodeURIComponent("Penyata dimuat naik dan dipadankan dengan lejar.")}`);
}

export async function rematch(slug: string, id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rematch_bank_statement", { p_statement: id });
  const back = `/o/${slug}/kewangan/penyata-bank/${id}`;
  if (error) redirect(`${back}?err=${encodeURIComponent(friendlyError(error))}`);
  revalidatePath(back);
  redirect(`${back}?ok=${encodeURIComponent(`${data ?? 0} baris baharu dipadankan.`)}`);
}

export async function deleteStatement(slug: string, id: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_bank_statement", { p_statement: id });
  if (error) redirect(`/o/${slug}/kewangan/penyata-bank/${id}?err=${encodeURIComponent(friendlyError(error))}`);
  revalidatePath(`/o/${slug}/kewangan/penyata-bank`);
  redirect(`/o/${slug}/kewangan/penyata-bank?ok=${encodeURIComponent("Penyata dipadam.")}`);
}
