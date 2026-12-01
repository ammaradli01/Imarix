import Link from "next/link";
import { getOrgContext, myOrgs } from "@/lib/org";
import { can } from "@/lib/roles";
import { Logo } from "@/components/Logo";
import { OrgNav } from "@/components/OrgNav";
import { signOut } from "@/app/actions";
import { getSubscription, tarikh } from "@/lib/subscription";

export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, org, roles, profile, user } = await getOrgContext(slug);
  const sub = await getSubscription(supabase, org.id);
  const billing = can.manageBilling(roles);
  const orgs = await myOrgs();
  const items = [
    { href: "", label: "Utama" },
    { href: "kewangan", label: "Kewangan" },
    { href: "profil", label: "Profil" },
    { href: "pengguna", label: "Pengguna" },
    { href: "langganan", label: "Langganan" },
  ];
  // Notifikasi bermula 7 hari sebelum percubaan atau langganan berbayar tamat
  const soon = (sub.state === "percubaan" || sub.state === "aktif") && sub.daysLeft <= 7;
  const warn = soon || sub.state === "tamat" || sub.state === "dibatalkan";
  return (
    <>
      <header className="topbar">
        <Link href={`/o/${slug}`} className="flex items-center gap-2.5 no-underline" style={{ color: "var(--ink)" }}>
          <Logo />
          <span className="leading-tight"><b className="block">{org.name}</b><small style={{ color: "var(--mute)" }}>IMARIX</small></span>
        </Link>
        <OrgNav slug={slug} items={items} />
        <details className="relative">
          <summary className="btn btn-sm cursor-pointer" aria-label="Menu akaun">{(profile?.full_name || user.email || "?").split(" ")[0]} ▾</summary>
          <div className="menu">
            <div className="px-3 py-2 text-xs" style={{ color: "var(--mute)" }}>{user.email}</div>
            <Link href="/akaun">Akaun saya</Link>
            {can.viewAudit(roles) && <Link href={`/o/${slug}/audit`}>Log audit</Link>}
            {orgs.filter((o) => o.slug !== slug).map((o) => <Link key={o.id} href={`/o/${o.slug}`}>Tukar ke {o.name}</Link>)}
            <Link href="/onboarding">+ Daftar masjid lain</Link>
            <Link href={`/lapor?page=/o/${slug}`}>Lapor masalah</Link>
            <form action={signOut}><button type="submit">Log keluar</button></form>
          </div>
        </details>
      </header>
      {warn && (
        <div className={`subbar${soon ? "" : " bad"}`} role="status">
          <span>{sub.state === "percubaan"
            ? `Percubaan percuma tamat dalam ${sub.daysLeft} hari (${tarikh(sub.until)}).`
            : sub.state === "aktif"
              ? `Langganan IMARIX tamat dalam ${sub.daysLeft} hari (${tarikh(sub.until)}). Sambung sekarang supaya tidak terputus.`
              : "Langganan masjid ini telah tamat. Data anda selamat; sambung langganan untuk terus merekod."}</span>
          {billing
            ? <Link className="btn btn-sm btn-pri" href={`/o/${slug}/langganan`}>{sub.state === "percubaan" ? "Pilih pelan" : "Sambung langganan"}</Link>
            : <small>Maklumkan kepada Pentadbir, Nazir atau Bendahari.</small>}
        </div>
      )}
      <main className="main">{children}</main>
    </>
  );
}
