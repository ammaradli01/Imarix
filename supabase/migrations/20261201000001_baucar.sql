-- IMARIX — Fasa 1.2 bahagian 3: Baucar bayaran (BR-KMS 007) dengan kelulusan ikut had kuasa
--
-- Garis Panduan 2023:
-- * 7.3.1  Baucar disediakan oleh Bendahari / Penolong Bendahari dan diluluskan oleh Pegawai Pengawal (Nazir / Pengerusi).
-- * 7.2.1  Bayaran melalui cek berpalang atau EFT. Tunai hanya daripada Panjar Wang Runcit (modul berasingan).
-- * 8.1.1  Had kuasa melulus bayaran:
--            sehingga RM5,000          Pegawai Pengawal
--            RM5,000.01 – RM50,000     Pegawai Pengawal dan Bendahari
--            RM50,000.01 – RM500,000   Mesyuarat Jawatankuasa (rujukan minit wajib) + Pegawai Pengawal
--            melebihi RM500,000        JATUMS (rujukan kelulusan wajib) + Pegawai Pengawal
-- * Pengasingan tugas: penyedia baucar tidak boleh meluluskan baucar yang sama.
-- Jurnal dipos semasa bayaran dibuat (Debit belanja, Kredit bank).

create type public.voucher_status as enum ('menunggu', 'diluluskan', 'ditolak', 'dibayar', 'dibatalkan');
create type public.voucher_method as enum ('cek', 'pindahan', 'online');

create table public.payment_vouchers (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  voucher_no       text not null,
  voucher_date     date not null,
  payee            text not null check (char_length(payee) between 2 and 150),
  payee_ref        text check (char_length(payee_ref) <= 120),          -- no. akaun bank / SSM / KP penerima (pilihan)
  category         text not null,
  description      text not null check (char_length(description) between 2 and 400),
  amount           numeric(14,2) not null check (amount > 0 and amount <= 100000000),
  invoice_ref      text check (char_length(invoice_ref) <= 120),
  method           public.voucher_method not null,
  bank_account_id  uuid not null references public.bank_accounts(id),
  tier             smallint not null check (tier between 1 and 4),
  meeting_ref      text check (char_length(meeting_ref) <= 120),        -- rujukan minit mesyuarat (tahap 3+)
  jatums_ref       text check (char_length(jatums_ref) <= 120),         -- rujukan kelulusan JATUMS (tahap 4)
  status           public.voucher_status not null default 'menunggu',
  prepared_by      uuid references auth.users(id) on delete set null,
  approved_at      timestamptz,
  rejected_reason  text check (char_length(rejected_reason) <= 300),
  paid_on          date,
  payment_ref      text check (char_length(payment_ref) <= 80),         -- no. cek / rujukan EFT
  paid_by          uuid references auth.users(id) on delete set null,
  journal_id       uuid references public.journal_entries(id),
  cancel_reason    text check (char_length(cancel_reason) <= 300),
  cancelled_by     uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, voucher_no)
);
create index payment_vouchers_org on public.payment_vouchers (organization_id, voucher_date desc);
create index payment_vouchers_status on public.payment_vouchers (organization_id, status);

create table public.voucher_approvals (
  id              uuid primary key default gen_random_uuid(),
  voucher_id      uuid not null references public.payment_vouchers(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  approver_id     uuid not null references auth.users(id),
  capacity        text not null check (capacity in ('pegawai_pengawal', 'bendahari')),
  note            text check (char_length(note) <= 300),
  created_at      timestamptz not null default now(),
  unique (voucher_id, capacity),
  unique (voucher_id, approver_id)
);

create trigger payment_vouchers_touch before update on public.payment_vouchers for each row execute function app.touch_updated_at();
create trigger payment_vouchers_freeze_org before update on public.payment_vouchers for each row execute function app.freeze_org_id();
create trigger payment_vouchers_audit after insert or update or delete on public.payment_vouchers for each row execute function app.audit_row();
create trigger payment_vouchers_no_delete before delete on public.payment_vouchers for each row execute function app.no_delete();
create trigger voucher_approvals_audit after insert or update or delete on public.voucher_approvals for each row execute function app.audit_row();
create trigger voucher_approvals_no_change before update or delete on public.voucher_approvals for each row execute function app.no_delete();

create or replace function app.voucher_tier(p_amount numeric)
returns smallint language sql immutable as $$
  select case when p_amount <= 5000 then 1 when p_amount <= 50000 then 2 when p_amount <= 500000 then 3 else 4 end::smallint;
$$;

create or replace function app.voucher_categories()
returns text[] language sql immutable as $$
  select array['utiliti','pejabat','emolumen','keraian','selenggara','dakwah','sosial','aset','ekonomi','khas_belanja','pelbagai','deposit'];
$$;

create or replace function public.create_voucher(
  p_org uuid, p_date date, p_payee text, p_payee_ref text, p_category text, p_desc text, p_amount numeric,
  p_invoice_ref text, p_method public.voucher_method, p_bank_account uuid, p_meeting_ref text, p_jatums_ref text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_tier smallint;
begin
  if not app.has_role(p_org, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh menyediakan baucar' using errcode = '42501';
  end if;
  if p_date > (now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Tarikh baucar tidak boleh pada masa depan' using errcode = '23514'; end if;
  if not (p_category = any(app.voucher_categories())) then raise exception 'Kategori perbelanjaan tidak sah' using errcode = '23514'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'Amaun mesti lebih daripada RM0 dengan 2 tempat perpuluhan' using errcode = '23514'; end if;
  if char_length(trim(coalesce(p_payee, ''))) < 2 then raise exception 'Nyatakan nama penerima bayaran' using errcode = '23514'; end if;
  if char_length(trim(coalesce(p_desc, ''))) < 2 then raise exception 'Nyatakan butiran bayaran' using errcode = '23514'; end if;
  if not exists (select 1 from public.bank_accounts where id = p_bank_account and organization_id = p_org) then
    raise exception 'Pilih akaun bank masjid yang membayar' using errcode = '23514';
  end if;
  v_tier := app.voucher_tier(p_amount);
  if v_tier >= 3 and char_length(trim(coalesce(p_meeting_ref, ''))) < 3 then
    raise exception 'Bayaran melebihi RM50,000 perlu kelulusan Mesyuarat Jawatankuasa. Masukkan rujukan minit.' using errcode = '23514';
  end if;
  if v_tier = 4 and char_length(trim(coalesce(p_jatums_ref, ''))) < 3 then
    raise exception 'Bayaran melebihi RM500,000 perlu kelulusan JATUMS. Masukkan rujukan kelulusan.' using errcode = '23514';
  end if;
  insert into public.payment_vouchers (id, organization_id, voucher_no, voucher_date, payee, payee_ref, category, description, amount,
    invoice_ref, method, bank_account_id, tier, meeting_ref, jatums_ref, prepared_by)
  values (v_id, p_org, app.next_doc_no(p_org, 'PV', p_date), p_date, trim(p_payee), nullif(trim(p_payee_ref), ''), p_category, trim(p_desc), p_amount,
    nullif(trim(p_invoice_ref), ''), p_method, p_bank_account, v_tier, nullif(trim(p_meeting_ref), ''), nullif(trim(p_jatums_ref), ''), auth.uid());
  return v_id;
end; $$;

-- Adakah kelulusan baucar sudah lengkap?
create or replace function app.voucher_fully_approved(p_voucher uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v public.payment_vouchers; has_pp boolean; has_bd boolean;
begin
  select * into v from public.payment_vouchers where id = p_voucher;
  has_pp := exists (select 1 from public.voucher_approvals where voucher_id = p_voucher and capacity = 'pegawai_pengawal');
  has_bd := exists (select 1 from public.voucher_approvals where voucher_id = p_voucher and capacity = 'bendahari')
            or exists (select 1 from public.memberships m where m.organization_id = v.organization_id and m.user_id = v.prepared_by
                         and m.role = 'treasurer' and m.status = 'active');
  return has_pp and (v.tier <> 2 or has_bd);
end; $$;

-- Lulus: pemanggil menandatangani dalam kapasiti yang masih diperlukan
create or replace function public.approve_voucher(p_voucher uuid, p_note text)
returns text language plpgsql security definer set search_path = '' as $$
declare v public.payment_vouchers; v_cap text;
begin
  select * into v from public.payment_vouchers where id = p_voucher for update;
  if not found then raise exception 'Baucar tidak dijumpai' using errcode = '42501'; end if;
  if not app.has_role(v.organization_id, array['chairman','treasurer']::public.app_role[]) then
    raise exception 'Hanya Pegawai Pengawal (Nazir/Pengerusi) atau Bendahari boleh meluluskan baucar' using errcode = '42501';
  end if;
  if v.status <> 'menunggu' then raise exception 'Baucar ini tidak lagi menunggu kelulusan' using errcode = '23514'; end if;
  if v.prepared_by = auth.uid() then raise exception 'Penyedia baucar tidak boleh meluluskan baucar sendiri' using errcode = '42501'; end if;
  if exists (select 1 from public.voucher_approvals where voucher_id = p_voucher and approver_id = auth.uid()) then
    raise exception 'Anda sudah meluluskan baucar ini' using errcode = '23514';
  end if;

  if app.has_role(v.organization_id, array['chairman']::public.app_role[])
     and not exists (select 1 from public.voucher_approvals where voucher_id = p_voucher and capacity = 'pegawai_pengawal') then
    v_cap := 'pegawai_pengawal';
  elsif v.tier = 2 and app.has_role(v.organization_id, array['treasurer']::public.app_role[])
     and not exists (select 1 from public.voucher_approvals where voucher_id = p_voucher and capacity = 'bendahari') then
    v_cap := 'bendahari';
  else
    raise exception 'Kelulusan anda tidak diperlukan untuk baucar ini. Ia menunggu Pegawai Pengawal (Nazir/Pengerusi).' using errcode = '42501';
  end if;

  insert into public.voucher_approvals (voucher_id, organization_id, approver_id, capacity, note)
  values (p_voucher, v.organization_id, auth.uid(), v_cap, nullif(trim(p_note), ''));
  if app.voucher_fully_approved(p_voucher) then
    update public.payment_vouchers set status = 'diluluskan', approved_at = now() where id = p_voucher;
    return 'diluluskan';
  end if;
  return 'menunggu';
end; $$;

create or replace function public.reject_voucher(p_voucher uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.payment_vouchers;
begin
  select * into v from public.payment_vouchers where id = p_voucher for update;
  if not found then raise exception 'Baucar tidak dijumpai' using errcode = '42501'; end if;
  if not app.has_role(v.organization_id, array['chairman','treasurer']::public.app_role[]) then
    raise exception 'Hanya Pegawai Pengawal atau Bendahari boleh menolak baucar' using errcode = '42501';
  end if;
  if v.prepared_by = auth.uid() then raise exception 'Penyedia tidak boleh menolak baucar sendiri; gunakan Batalkan' using errcode = '42501'; end if;
  if v.status <> 'menunggu' then raise exception 'Baucar ini tidak lagi menunggu kelulusan' using errcode = '23514'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Nyatakan sebab penolakan' using errcode = '23514'; end if;
  update public.payment_vouchers set status = 'ditolak', rejected_reason = trim(p_reason) where id = p_voucher;
end; $$;

-- Bayar: pos jurnal Debit belanja, Kredit bank
create or replace function public.pay_voucher(p_voucher uuid, p_date date, p_ref text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.payment_vouchers; v_bank uuid; v_j uuid;
begin
  select * into v from public.payment_vouchers where id = p_voucher for update;
  if not found then raise exception 'Baucar tidak dijumpai' using errcode = '42501'; end if;
  if not app.has_role(v.organization_id, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh merekod bayaran' using errcode = '42501';
  end if;
  if v.status <> 'diluluskan' or not app.voucher_fully_approved(p_voucher) then
    raise exception 'Baucar mesti diluluskan sepenuhnya sebelum dibayar' using errcode = '23514';
  end if;
  if p_date < v.voucher_date then raise exception 'Tarikh bayaran tidak boleh sebelum tarikh baucar' using errcode = '23514'; end if;
  if p_date > (now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Tarikh bayaran tidak boleh pada masa depan' using errcode = '23514'; end if;
  if v.method = 'cek' and char_length(trim(coalesce(p_ref, ''))) < 3 then raise exception 'Masukkan nombor cek' using errcode = '23514'; end if;
  select id into v_bank from public.accounts where bank_account_id = v.bank_account_id and organization_id = v.organization_id;
  if v_bank is null then raise exception 'Akaun bank baucar tidak lagi wujud' using errcode = '23514'; end if;
  v_j := app.post_journal(v.organization_id, p_date, 'Baucar ' || v.voucher_no || ': ' || v.payee, 'baucar', v.id, jsonb_build_array(
    jsonb_build_object('account', app.account_id(v.organization_id, v.category), 'debit', v.amount),
    jsonb_build_object('account', v_bank, 'credit', v.amount)));
  update public.payment_vouchers set status = 'dibayar', paid_on = p_date, payment_ref = nullif(trim(p_ref), ''), paid_by = auth.uid(), journal_id = v_j
   where id = p_voucher;
end; $$;

create or replace function public.cancel_voucher(p_voucher uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.payment_vouchers; d date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  select * into v from public.payment_vouchers where id = p_voucher for update;
  if not found then raise exception 'Baucar tidak dijumpai' using errcode = '42501'; end if;
  if not app.has_role(v.organization_id, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh membatalkan baucar' using errcode = '42501';
  end if;
  if v.status = 'dibatalkan' then return; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Nyatakan sebab pembatalan' using errcode = '23514'; end if;
  if v.journal_id is not null then perform app.reverse_journal(v.journal_id, d, trim(p_reason)); end if;
  update public.payment_vouchers set status = 'dibatalkan', cancel_reason = trim(p_reason), cancelled_by = auth.uid() where id = p_voucher;
end; $$;

alter table public.payment_vouchers enable row level security;
alter table public.voucher_approvals enable row level security;
create policy payment_vouchers_select on public.payment_vouchers for select to authenticated
  using (app.has_role(organization_id, array['org_admin','chairman','treasurer','auditor']::public.app_role[]));
create policy voucher_approvals_select on public.voucher_approvals for select to authenticated
  using (app.has_role(organization_id, array['org_admin','chairman','treasurer','auditor']::public.app_role[]));
grant select on public.payment_vouchers, public.voucher_approvals to authenticated;
revoke insert, update, delete on public.payment_vouchers, public.voucher_approvals from authenticated, anon;
grant execute on function public.create_voucher(uuid, date, text, text, text, text, numeric, text, public.voucher_method, uuid, text, text) to authenticated;
grant execute on function public.approve_voucher(uuid, text) to authenticated;
grant execute on function public.reject_voucher(uuid, text) to authenticated;
grant execute on function public.pay_voucher(uuid, date, text) to authenticated;
grant execute on function public.cancel_voucher(uuid, text) to authenticated;
