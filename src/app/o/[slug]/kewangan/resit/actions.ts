"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/org";
import { METHODS, RECEIPT_CATEGORIES } from "@/lib/finance";

const go = (path: string, k: "ok" | "err", m: string) => redirect(`${path}?${k}=${encodeURIComponent(m)}`);

export async function issueReceipt(slug: string, orgId: string, fd: FormData) {
  const base = `/o/${slug}/kewangan/resit/baru`;
  const p = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarikh tidak sah"),
    from: z.string().trim().min(2, "Nyatakan nama pembayar").max(150),
    contact: z.string().trim().max(120).optional(),
    category: z.enum(RECEIPT_CATEGORIES.map((c) => c.key) as [string, ...string[]]),
    desc: z.string().trim().min(2, "Nyatakan tujuan bayaran").max(300),
    amount: z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, "Amaun tidak sah (contoh: 250.50)"),
    method: z.enum(METHODS.map((m) => m.key) as [string, ...string[]]),
    ref: z.string().trim().max(80).optional(),
    bank: z.string().uuid().optional(),
  }).safeParse({
    date: fd.get("date"), from: fd.get("from"), contact: fd.get("contact") || undefined, category: fd.get("category"), desc: fd.get("desc"),
    amount: String(fd.get("amount") ?? "").replace(/,/g, ""), method: fd.get("method"), ref: fd.get("ref") || undefined, bank: fd.get("bank") || undefined,
  });
  if (!p.success) go(base, "err", p.error.issues[0].message);
  const v = p.data!;
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("issue_receipt", {
    p_org: orgId, p_date: v.date, p_from: v.from, p_contact: v.contact ?? null, p_category: v.category, p_desc: v.desc,
    p_amount: Number(v.amount), p_method: v.method, p_method_ref: v.ref ?? null, p_bank_account: v.method === "tunai" ? null : v.bank ?? null,
  });
  if (error) go(base, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(`/o/${slug}/kewangan/resit/${id}`, "ok", "Resit dikeluarkan dan dipos ke lejar.");
}

export async function bankReceipt(slug: string, id: string, fd: FormData) {
  const back = `/o/${slug}/kewangan/resit/${id}`;
  const p = z.object({ bank: z.string().uuid("Pilih akaun bank"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), ref: z.string().max(80).optional() })
    .safeParse({ bank: fd.get("bank"), date: fd.get("date"), ref: fd.get("ref") || undefined });
  if (!p.success) go(back, "err", p.error.issues[0].message);
  const supabase = await createClient();
  const { error } = await supabase.rpc("bank_receipt", { p_receipt: id, p_bank_account: p.data!.bank, p_date: p.data!.date, p_ref: p.data!.ref ?? null });
  if (error) go(back, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(back, "ok", "Bank-in direkod.");
}

export async function cancelReceipt(slug: string, id: string, fd: FormData) {
  const back = `/o/${slug}/kewangan/resit/${id}`;
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 5) go(back, "err", "Nyatakan sebab pembatalan (sekurang-kurangnya 5 aksara).");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_receipt", { p_receipt: id, p_reason: reason });
  if (error) go(back, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(back, "ok", "Resit dibatalkan. Catatan pembalikan telah dipos; rekod asal disimpan.");
}
