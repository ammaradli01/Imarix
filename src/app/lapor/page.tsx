import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { currentUser, msg, myOrgs } from "@/lib/org";
import { Flash } from "@/components/Flash";
import { Logo } from "@/components/Logo";
import { SubmitButton } from "@/components/SubmitButton";
import { submitIssue } from "./actions";

export const metadata: Metadata = { title: "Lapor masalah — IMARIX" };

export default async function Lapor({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const m = msg(sp);
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect(`/login?next=/lapor`);
  const orgs = await myOrgs();
  const fromSlug = sp.page?.match(/^\/o\/([^/]+)/)?.[1];
  const def = orgs.find((o) => o.slug === fromSlug)?.id ?? orgs[0]?.id ?? "";
  return (
    <>
      <header className="topbar"><Link href="/app"><Logo /></Link><Link className="btn btn-sm" href={sp.page?.startsWith("/") ? sp.page : "/app"}>← Kembali</Link></header>
      <main className="main" style={{ maxWidth: 640 }}>
        <h1 className="page">Lapor masalah</h1>
        <p className="sub">Ada yang tidak berfungsi, mengelirukan atau salah kira? Beritahu kami. Laporan terus sampai kepada pasukan IMARIX.</p>
        <Flash {...m} />
        {!m.ok && (
          <form action={submitIssue} className="card grid gap-4 mt-4">
            {orgs.length > 1 ? <label className="field">Masjid / surau<select className="input" name="org" defaultValue={def}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
              : <input type="hidden" name="org" value={def} />}
            <input type="hidden" name="page" value={(sp.page ?? "").slice(0, 280) + (sp.kod ? ` [kod ${sp.kod}]` : "")} />
            <label className="field">Apa yang berlaku?<textarea className="input" name="message" required minLength={5} maxLength={2000} rows={6}
              placeholder="cth. Saya tekan Keluarkan resit tetapi halaman kosong. Berlaku pada 3 Disember, kira-kira jam 9 malam." /></label>
            <small style={{ color: "var(--mute)" }}>Jangan masukkan kata laluan atau nombor akaun penuh. Kami akan balas ke emel {user.email}.</small>
            <SubmitButton pendingText="Menghantar…">Hantar laporan</SubmitButton>
          </form>
        )}
      </main>
    </>
  );
}
