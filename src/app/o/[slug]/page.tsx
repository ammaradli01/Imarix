import Link from "next/link";
import { getOrgContext, msg } from "@/lib/org";
import { ROLE_LABEL, can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { skipSetup, showSetup, isSetupSkipped } from "./actions";

export default async function OrgHome({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const m = msg(await searchParams);
  const { supabase, org, roles, profile, user } = await getOrgContext(slug);
  const { data: toApprove } = roles.includes("chairman")
    ? await supabase.from("payment_vouchers").select("id").eq("organization_id", org.id).eq("status", "menunggu").neq("prepared_by", user.id)
    : { data: [] as { id: string }[] };
  const [{ count: members }, { data: bank }] = await Promise.all([
    supabase.from("memberships").select("user_id", { count: "exact", head: true }).eq("organization_id", org.id),
    can.viewBank(roles) ? supabase.from("bank_accounts").select("id").eq("organization_id", org.id) : Promise.resolve({ data: null }),
  ]);
  const { data: roleRows } = await supabase.from("memberships").select("role").eq("organization_id", org.id).eq("status", "active");
  const have = new Set((roleRows ?? []).map((r) => r.role));
  const steps = [
    { done: true, t: "Daftar masjid", d: "Akaun masjid telah dicipta", href: "" },
    { done: !!(org.address && org.postcode && org.phone), t: "Lengkapkan profil masjid", d: "Alamat, poskod, telefon dan daerah untuk borang rasmi", href: "profil" },
    { done: bank ? bank.length > 0 : null, t: "Tambah akaun bank", d: "Akaun semasa masjid (SOP 8.2.1)", href: "profil#bank" },
    { done: have.has("chairman") && have.has("treasurer"), t: "Jemput Nazir dan Bendahari", d: "Penyedia dan pelulus baucer mesti orang berbeza", href: "pengguna" },
    { done: have.has("auditor"), t: "Jemput Pemeriksa Kira-kira", d: "Untuk menyemak penyata 6 bulanan", href: "pengguna" },
  ];
  const doneN = steps.filter((s) => s.done).length;
  const skipped = doneN < steps.length && (await isSetupSkipped(org.id));
  return (
    <>
      <Flash {...m} />
      {(toApprove ?? []).length > 0 && (
        <Link href={`/o/${slug}/kewangan/baucar`} className="alert" style={{ display: "block", background: "var(--ambbg)", color: "var(--amb)", fontWeight: 700, textDecoration: "none" }}>
          {(toApprove ?? []).length} baucar bayaran menunggu kelulusan anda →
        </Link>
      )}
      <section className="hero">
        <div>
          <p className="text-xs font-extrabold tracking-[3px] mb-2" style={{ color: "var(--pri)" }}>{org.name.toUpperCase()}</p>
          <h1 className="page" style={{ fontSize: "clamp(32px,4.4vw,50px)" }}>Assalamualaikum, <em>{(profile?.full_name || "").split(" bin ")[0] || "tuan/puan"}</em></h1>
          <p className="sub">Anda log masuk sebagai {roles.map((r) => ROLE_LABEL[r]).join(", ")}. {skipped ? "" : doneN < steps.length ? `${steps.length - doneN} langkah lagi untuk menyiapkan akaun masjid.` : "Akaun masjid sudah lengkap."}</p>
          {skipped && (
            <form action={showSetup.bind(null, slug, org.id)} className="text-sm" style={{ color: "var(--mute)" }}>
              Persediaan akaun disembunyikan ({doneN}/{steps.length} selesai). <button type="submit" className="font-bold" style={{ color: "var(--pri)", background: "none", border: 0, padding: 0, cursor: "pointer", font: "inherit" }}>Tunjuk semula</button>
            </form>
          )}
        </div>
        {!skipped && <div className="card text-center">
          <div className="serif" style={{ fontSize: 56, color: "var(--pri)", lineHeight: 1 }}>{doneN}/{steps.length}</div>
          <div className="text-sm mt-1" style={{ color: "var(--mute)" }}>langkah persediaan selesai · {members ?? 0} peranan aktif</div>
        </div>}
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        {!skipped && <section className="card">
          <div className="flex items-center justify-between gap-2 mb-3"><h2 className="card-title" style={{ margin: 0 }}>Persediaan akaun</h2>
            {doneN < steps.length && <form action={skipSetup.bind(null, slug, org.id)}><button type="submit" className="btn btn-sm">Langkau dahulu</button></form>}</div>
          <div className="grid gap-2.5">
            {steps.map((s, i) => (
              <Link key={i} href={`/o/${slug}${s.href ? "/" + s.href : ""}`} className="check">
                <span className={`dot ${s.done ? "done" : ""}`}>{s.done ? "✓" : ""}</span>
                <span><b className="block text-[14.5px]">{s.t}</b><small style={{ color: "var(--mute)" }}>{s.done === null ? "Hanya Pentadbir/Bendahari boleh melihat" : s.d}</small></span>
              </Link>
            ))}
          </div>
        </section>}
        <section className="card">
          <h2 className="card-title">Kewangan</h2>
          <p className="text-sm" style={{ color: "var(--mute)" }}>Modul kewangan sedang dibina secara berperingkat. Yang bertanda Sedia boleh digunakan sekarang.</p>
          <ul className="mt-3 grid gap-2 text-sm">
            <li><span className="badge">Sedia</span> <Link href={`/o/${slug}/kewangan/kutipan`} style={{ color: "var(--pri)", fontWeight: 700 }}>Kutipan Jumaat dan tabung (BR-KMS 003)</Link></li>
            <li><span className="badge">Sedia</span> <Link href={`/o/${slug}/kewangan/resit`} style={{ color: "var(--pri)", fontWeight: 700 }}>Resit rasmi (BR-KMS 005)</Link></li>
            <li><span className="badge">Sedia</span> <Link href={`/o/${slug}/kewangan/baucar`} style={{ color: "var(--pri)", fontWeight: 700 }}>Baucar bayaran dan kelulusan (BR-KMS 007)</Link></li>
            {([["buku-tunai", "Buku Tunai (BR-KMS 002)"], ["laporan", "Laporan BR-KMS 018 dan 019"], ["penyata-bank", "Penyesuaian bank (BR-KMS 020)"]] as [string, string][]).map(([h, l]) => <li key={h}><span className="badge">Sedia</span> <Link href={`/o/${slug}/kewangan/${h}`} style={{ color: "var(--pri)", fontWeight: 700 }}>{l}</Link></li>)}
          </ul>
        </section>
      </div>
    </>
  );
}
