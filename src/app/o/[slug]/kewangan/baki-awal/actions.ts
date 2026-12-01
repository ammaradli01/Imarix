"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/org";

const go = (slug: string, k: "ok" | "err", m: string) => redirect(`/o/${slug}/kewangan/baki-awal?${k}=${encodeURIComponent(m)}`);
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").replace(/,/g, "").trim(); return s === "" ? 0 : Number(s); };

export async function setOpening(slug: string, orgId: string, bankIds: string[], fd: FormData) {
  const date = String(fd.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) go(slug, "err", "Tarikh tidak sah");
  const cash = num(fd.get("cash")), restricted = num(fd.get("restricted"));
  const banks = bankIds.map((id) => ({ bank_account_id: id, amount: num(fd.get(`bank_${id}`)) }));
  if ([cash, restricted, ...banks.map((b) => b.amount)].some((n) => !Number.isFinite(n) || n < 0)) go(slug, "err", "Amaun tidak sah");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_opening_balance", { p_org: orgId, p_date: date, p_cash: cash, p_banks: banks, p_restricted: restricted });
  if (error) go(slug, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(slug, "ok", "Baki awal disimpan. Buku Tunai dan laporan kini bermula dari baki ini.");
}

export async function cancelOpening(slug: string, orgId: string, fd: FormData) {
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 5) go(slug, "err", "Nyatakan sebab (sekurang-kurangnya 5 aksara).");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_opening_balance", { p_org: orgId, p_reason: reason });
  if (error) go(slug, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(slug, "ok", "Baki awal dibatalkan. Anda boleh memasukkannya semula.");
}
