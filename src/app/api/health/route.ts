import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

/** Untuk UptimeRobot: 200 jika aplikasi dan pangkalan data berfungsi, 503 jika tidak. */
export async function GET() {
  const t = Date.now();
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { data, error } = await sb.rpc("health_check");
    if (error || data !== "ok") throw new Error(error?.message ?? "db");
    return NextResponse.json({ status: "ok", db: "ok", ms: Date.now() - t }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "error", db: "down", ms: Date.now() - t }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
