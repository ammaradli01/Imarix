"use server";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

/** Dipanggil oleh sempadan ralat (error.tsx). Tidak pernah melontar ralat. */
export async function logClientError(page: string, message: string, digest?: string, stack?: string) {
  try {
    const ua = (await headers()).get("user-agent") ?? "";
    const supabase = await createClient();
    await supabase.rpc("log_client_error", {
      p_page: String(page).slice(0, 300), p_message: String(message || "Ralat tidak diketahui").slice(0, 1000),
      p_digest: digest ? String(digest).slice(0, 100) : null, p_stack: stack ? String(stack).slice(0, 4000) : null, p_user_agent: ua.slice(0, 300),
    });
  } catch { /* abaikan */ }
}
