import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Log ralat pelayar. Laluan API (bukan Server Action) supaya masih berfungsi walaupun halaman daripada versi lama. */
export async function POST(req: NextRequest) {
  try {
    const b = await req.json();
    const s = (v: unknown, n: number) => (typeof v === "string" && v ? v.slice(0, n) : null);
    const supabase = await createClient();
    await supabase.rpc("log_client_error", {
      p_page: s(b.page, 300), p_message: s(b.message, 1000) ?? "Ralat tidak diketahui", p_digest: s(b.digest, 100),
      p_stack: s(b.stack, 4000), p_user_agent: (req.headers.get("user-agent") ?? "").slice(0, 300),
    });
  } catch { /* abaikan */ }
  return new NextResponse(null, { status: 204 });
}
