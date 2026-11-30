"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/org";
import { DENOMS, KINDS } from "@/lib/finance";

const go = (path: string, k: "ok" | "err", m: string) => redirect(`${path}?${k}=${encodeURIComponent(m)}`);

export async function recordCollection(slug: string, orgId: string, fd: FormData) {
  const base = `/o/${slug}/kewangan/kutipan/baru`;
  const p = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarikh tidak sah"),
    kind: z.enum(KINDS.map((k) => k.key) as [string, ...string[]]),
    source: z.string().max(120).optional(),
    note: z.string().max(500).optional(),
  }).safeParse({ date: fd.get("date"), kind: fd.get("kind"), source: fd.get("source") || undefined, note: fd.get("note") || undefined });
  if (!p.success) go(base, "err", p.error.issues[0].message);
  const denominations: Record<string, number> = {};
  for (const d of DENOMS) {
    const n = Number(fd.get(`d_${d.key}`) || 0);
    if (!Number.isInteger(n) || n < 0) go(base, "err", `Bilangan ${d.label} tidak sah`);
    if (n > 0) denominations[d.key] = n;
  }
  const counters = [fd.get("c1"), fd.get("c2"), fd.get("c3")].map((c) => String(c ?? "").trim());
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("record_collection", {
    p_org: orgId, p_date: p.data!.date, p_kind: p.data!.kind, p_source_label: p.data!.source ?? null,
    p_denominations: denominations, p_counters: counters, p_note: p.data!.note ?? null,
  });
  if (error) go(base, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(`/o/${slug}/kewangan/kutipan/${id}`, "ok", "Kutipan direkod dan dipos ke lejar.");
}

export async function bankCollection(slug: string, id: string, fd: FormData) {
  const back = `/o/${slug}/kewangan/kutipan/${id}`;
  const p = z.object({ bank: z.string().uuid("Pilih akaun bank"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), ref: z.string().max(80).optional() })
    .safeParse({ bank: fd.get("bank"), date: fd.get("date"), ref: fd.get("ref") || undefined });
  if (!p.success) go(back, "err", p.error.issues[0].message);
  const supabase = await createClient();
  const { error } = await supabase.rpc("bank_collection", { p_collection: id, p_bank_account: p.data!.bank, p_date: p.data!.date, p_ref: p.data!.ref ?? null });
  if (error) go(back, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(back, "ok", "Bank-in direkod. Tunai dipindahkan ke akaun bank dalam lejar.");
}

export async function cancelCollection(slug: string, id: string, fd: FormData) {
  const back = `/o/${slug}/kewangan/kutipan/${id}`;
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 5) go(back, "err", "Nyatakan sebab pembatalan (sekurang-kurangnya 5 aksara).");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_collection", { p_collection: id, p_reason: reason });
  if (error) go(back, "err", friendlyError(error));
  revalidatePath(`/o/${slug}/kewangan`);
  go(back, "ok", "Kutipan dibatalkan. Catatan pembalikan telah dipos; rekod asal disimpan.");
}
