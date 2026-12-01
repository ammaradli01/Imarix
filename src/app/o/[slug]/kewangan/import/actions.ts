"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/org";

export async function importRows(slug: string, orgId: string, payload: string) {
  const back = `/o/${slug}/kewangan/import`;
  let rows: unknown[];
  try { rows = JSON.parse(payload); if (!Array.isArray(rows) || rows.length === 0) throw 0; } catch { redirect(`${back}?err=${encodeURIComponent("Tiada baris untuk diimport")}`); }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_transactions", { p_org: orgId, p_rows: rows! });
  if (error) redirect(`${back}?err=${encodeURIComponent(friendlyError(error))}`);
  revalidatePath(`/o/${slug}/kewangan`);
  redirect(`${back}?ok=${encodeURIComponent(`${data ?? rows!.length} transaksi diimport. Semak Buku Tunai.`)}`);
}
