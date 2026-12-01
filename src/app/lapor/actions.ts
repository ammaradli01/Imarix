"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/org";

export async function submitIssue(fd: FormData) {
  const p = z.object({ org: z.string().uuid().nullable(), page: z.string().max(300), message: z.string().trim().min(5, "Terangkan masalah (sekurang-kurangnya 5 aksara)").max(2000) })
    .safeParse({ org: fd.get("org") || null, page: String(fd.get("page") ?? ""), message: fd.get("message") });
  const back = (k: string, m: string) => redirect(`/lapor?${k}=${encodeURIComponent(m)}`);
  if (!p.success) back("err", p.error.issues[0].message);
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_issue", { p_org: p.data!.org, p_page: p.data!.page, p_message: p.data!.message, p_user_agent: ((await headers()).get("user-agent") ?? "").slice(0, 300) });
  if (error) back("err", friendlyError(error));
  back("ok", "Terima kasih. Laporan anda diterima dan pasukan IMARIX akan menghubungi anda melalui emel.");
}
