import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { getSubscription, canWrite } from "@/lib/subscription";
import { todayMY } from "@/lib/finance";
import { createVoucher } from "../actions";
import { VoucherForm } from "./VoucherForm";

export default async function BaucarBaru({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const sp = await searchParams; const m = msg(sp);
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.recordFinance(roles)) notFound();
  if (!canWrite((await getSubscription(supabase, org.id)).state)) redirect(`/o/${slug}/kewangan`);
  const { data: banks } = await supabase.from("bank_accounts").select("id, bank_name, account_no").eq("organization_id", org.id).order("is_primary", { ascending: false });
  return (
    <>
      <Link href={`/o/${slug}/kewangan/baucar`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Baucar</Link>
      <h1 className="page" style={{ marginTop: 8 }}>Sediakan baucar bayaran</h1>
      <p className="sub">BR-KMS 007. Baucar dihantar kepada Pegawai Pengawal untuk kelulusan sebelum bayaran dibuat.</p>
      <Flash {...m} />
      <VoucherForm action={createVoucher.bind(null, slug, org.id)} today={todayMY()} pre={sp}
        banks={(banks ?? []).map((b) => ({ id: b.id, label: `${b.bank_name} ****${b.account_no.replace(/\D/g, "").slice(-4)}` }))} />
    </>
  );
}
