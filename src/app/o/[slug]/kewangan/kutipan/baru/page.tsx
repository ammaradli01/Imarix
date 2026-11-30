import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSubscription, canWrite } from "@/lib/subscription";
import { getOrgContext, msg } from "@/lib/org";
import { can } from "@/lib/roles";
import { Flash } from "@/components/Flash";
import { todayMY } from "@/lib/finance";
import { recordCollection } from "../actions";
import { CollectionForm } from "./CollectionForm";

export default async function KutipanBaru({ params, searchParams }:
  { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params; const m = msg(await searchParams);
  const { supabase, org, roles } = await getOrgContext(slug);
  if (!can.recordFinance(roles)) notFound();
  if (!canWrite((await getSubscription(supabase, org.id)).state)) redirect(`/o/${slug}/kewangan`);
  return (
    <>
      <Link href={`/o/${slug}/kewangan/kutipan`} className="text-sm font-bold" style={{ color: "var(--pri)" }}>← Kutipan</Link>
      <h1 className="page" style={{ marginTop: 8 }}>Rekod kutipan</h1>
      <p className="sub">Masukkan bilangan wang bagi setiap denominasi. Jumlah dikira sendiri.</p>
      <Flash {...m} />
      <CollectionForm action={recordCollection.bind(null, slug, org.id)} today={todayMY()} />
    </>
  );
}
