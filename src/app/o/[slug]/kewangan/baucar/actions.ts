"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/org";
import { VMETHODS, VOUCHER_CATEGORIES } from "@/lib/finance";

const go = (path: string, k: "ok" | "err", m: string) => redirect(`${path}?${k}=${encodeURIComponent(m)}`);

export async function createVoucher(slug: string, orgId: string, fd: FormData) {
  const base = `/o/${slug}/kewangan/baucar/baru`;
  const p = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarikh tidak sah"),
    payee: z.string().trim().min(2, "Nyatakan nama penerima bayaran").max(150),
    payeeRef: z.string().trim().max(120).optional(),
    category: z.enum(VOUCHER_CATEGORIES.map((c) => c.key) as [string, ...string[]]),
    desc: z.string().trim().min(2, "Nyatakan butiran bayaran").max(400),
    amount: z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, "Amaun tidak sah (contoh: 1250.00)"),
    invoice: z.string().trim().max(120).optional(),
    method: z.enum(VMETHODS.map((m) => m.key) as [string, ...string[]]),
    bank: z.string().uuid("Pilih akaun bank masjid"),
    meeting: z.string().trim().max(120).optional(),
    jatums: z.string().trim().max(120).optional(),
  }).safeParse({
    date: fd.get("date"), payee: fd.get("payee"), payeeRef: fd.get("payeeRef") || undefined, category: fd.get("category"), desc: fd.get("desc"),
    amount: String(fd.get("amount") ?? "").replace(/,/g, ""), invoice: fd.get("invoice") || undefined, method: fd.get("method"), bank: fd.get("bank"),
    meeting: fd.get("meeting") || undefined, jatums: fd.get("jatums") || undefined,
  });
  if (!p.success) go(base, "err", p.error.issues[0].message);
  const v = p.data!;
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_voucher", {
    p_org: orgId, p_date: v.date, p_payee: v.payee, p_payee_ref: v.payeeRef ?? null, p_category: v.category, p_desc: v.desc,
    p_amount: Number(v.amount), p_invoice_ref: v.invoice ?? null, p_method: v.method, p_bank_account: v.bank,
    p_meeting_ref: v.meeting ?? null, p_jatums_ref: v.jatums ?? null,
  });
  if (error) go(base, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(`/o/${slug}/kewangan/baucar/${id}`, "ok", "Baucar disediakan dan dihantar untuk kelulusan.");
}

export async function approveVoucher(slug: string, id: string, fd: FormData) {
  const back = `/o/${slug}/kewangan/baucar/${id}`;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("approve_voucher", { p_voucher: id, p_note: String(fd.get("note") ?? "").trim() || null });
  if (error) go(back, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(back, "ok", data === "diluluskan" ? "Baucar diluluskan. Bendahari boleh membuat bayaran." : "Kelulusan anda direkod. Menunggu kelulusan seterusnya.");
}

export async function rejectVoucher(slug: string, id: string, fd: FormData) {
  const back = `/o/${slug}/kewangan/baucar/${id}`;
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 5) go(back, "err", "Nyatakan sebab penolakan (sekurang-kurangnya 5 aksara).");
  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_voucher", { p_voucher: id, p_reason: reason });
  if (error) go(back, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(back, "ok", "Baucar ditolak.");
}

export async function payVoucher(slug: string, id: string, fd: FormData) {
  const back = `/o/${slug}/kewangan/baucar/${id}`;
  const p = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), ref: z.string().trim().max(80).optional() })
    .safeParse({ date: fd.get("date"), ref: fd.get("ref") || undefined });
  if (!p.success) go(back, "err", "Tarikh bayaran tidak sah");
  const supabase = await createClient();
  const { error } = await supabase.rpc("pay_voucher", { p_voucher: id, p_date: p.data!.date, p_ref: p.data!.ref ?? null });
  if (error) go(back, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(back, "ok", "Bayaran direkod dan dipos ke lejar.");
}

export async function cancelVoucher(slug: string, id: string, fd: FormData) {
  const back = `/o/${slug}/kewangan/baucar/${id}`;
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 5) go(back, "err", "Nyatakan sebab pembatalan (sekurang-kurangnya 5 aksara).");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_voucher", { p_voucher: id, p_reason: reason });
  if (error) go(back, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(back, "ok", "Baucar dibatalkan.");
}
