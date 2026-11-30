-- IMARIX — Fasa 1.2 bahagian 2: Resit rasmi (BR-KMS 005)
-- Resit dikeluarkan untuk terimaan selain kutipan tabung: derma, sumbangan, sewa, hibah, deposit dan lain-lain.
-- Nombor resit berturutan berterusan mengikut awalan masjid (cth. A00001), tidak bermula semula setiap tahun.
-- Terimaan tunai masuk ke Tunai di tangan dan perlu dibankkan; terimaan bukan tunai terus ke akaun bank.

create type public.receipt_status as enum ('sah', 'dibankkan', 'dibatalkan');
create type public.payment_method as enum ('tunai', 'cek', 'pindahan', 'duitnow', 'fpx', 'kad');

create table public.receipts (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  receipt_no       text not null,
  receipt_date     date not null,
  received_from    text not null check (char_length(received_from) between 2 and 150),
  payer_contact    text check (char_length(payer_contact) <= 120),
  category         text not null,                         -- kunci akaun hasil (atau 'deposit')
  description      text not null check (char_length(description) between 2 and 300),
  amount           numeric(14,2) not null check (amount > 0 and amount <= 10000000),
  method           public.payment_method not null,
  method_ref       text check (char_length(method_ref) <= 80),  -- no. cek / rujukan pindahan
  status           public.receipt_status not null default 'sah',
  journal_id       uuid references public.journal_entries(id),
  bank_account_id  uuid references public.bank_accounts(id),
  banked_on        date,
  bank_ref         text check (char_length(bank_ref) <= 80),
  bank_journal_id  uuid references public.journal_entries(id),
  cancel_reason    text check (char_length(cancel_reason) <= 300),
  created_by       uuid references auth.users(id) on delete set null,
  banked_by        uuid references auth.users(id) on delete set null,
  cancelled_by     uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, receipt_no)
);
create index receipts_org_date on public.receipts (organization_id, receipt_date desc);

create trigger receipts_touch before update on public.receipts for each row execute function app.touch_updated_at();
create trigger receipts_freeze_org before update on public.receipts for each row execute function app.freeze_org_id();
create trigger receipts_audit after insert or update or delete on public.receipts for each row execute function app.audit_row();
create trigger receipts_no_delete before delete on public.receipts for each row execute function app.no_delete();

-- Kategori yang boleh digunakan pada resit (kutipan tabung Jumaat guna BR-KMS 003)
create or replace function app.receipt_categories()
returns text[] language sql immutable as $$
  select array['harian','raya','korporat','tahlil','aktiviti','khas','sewa','elaun','labur','hibah','lain','deposit'];
$$;

create or replace function public.issue_receipt(
  p_org uuid, p_date date, p_from text, p_contact text, p_category text, p_desc text,
  p_amount numeric, p_method public.payment_method, p_method_ref text, p_bank_account uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_no text; v_prefix text; v_j uuid; v_debit uuid; v_credit uuid; v_amt numeric(14,2);
begin
  if not app.has_role(p_org, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh mengeluarkan resit' using errcode = '42501';
  end if;
  if p_date > (now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Tarikh resit tidak boleh pada masa depan' using errcode = '23514'; end if;
  if not (p_category = any(app.receipt_categories())) then raise exception 'Kategori terimaan tidak sah' using errcode = '23514'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'Amaun mesti lebih daripada RM0 dengan 2 tempat perpuluhan' using errcode = '23514'; end if;
  v_amt := p_amount;
  if char_length(trim(coalesce(p_from, ''))) < 2 then raise exception 'Nyatakan nama pembayar' using errcode = '23514'; end if;
  if char_length(trim(coalesce(p_desc, ''))) < 2 then raise exception 'Nyatakan tujuan bayaran' using errcode = '23514'; end if;

  if p_method = 'tunai' then
    v_debit := app.account_id(p_org, 'tunai');
  else
    if p_method = 'cek' and char_length(trim(coalesce(p_method_ref, ''))) < 3 then
      raise exception 'Nyatakan nombor cek' using errcode = '23514';
    end if;
    select id into v_debit from public.accounts where bank_account_id = p_bank_account and organization_id = p_org;
    if v_debit is null then raise exception 'Pilih akaun bank yang menerima wang' using errcode = '23514'; end if;
  end if;
  v_credit := app.account_id(p_org, p_category);

  select receipt_prefix into v_prefix from public.organizations where id = p_org;
  v_no := v_prefix || lpad(split_part(app.next_doc_no(p_org, 'RS', date '2000-01-01', 5), '-', 3), 5, '0');

  v_j := app.post_journal(p_org, p_date, 'Resit ' || v_no || ': ' || trim(p_from), 'resit', v_id, jsonb_build_array(
    jsonb_build_object('account', v_debit, 'debit', v_amt),
    jsonb_build_object('account', v_credit, 'credit', v_amt)));

  insert into public.receipts (id, organization_id, receipt_no, receipt_date, received_from, payer_contact, category, description, amount,
    method, method_ref, status, journal_id, bank_account_id, banked_on, created_by)
  values (v_id, p_org, v_no, p_date, trim(p_from), nullif(trim(p_contact), ''), p_category, trim(p_desc), v_amt,
    p_method, nullif(trim(p_method_ref), ''), case when p_method = 'tunai' then 'sah'::public.receipt_status else 'dibankkan'::public.receipt_status end, v_j,
    case when p_method = 'tunai' then null else p_bank_account end, case when p_method = 'tunai' then null else p_date end, auth.uid());
  return v_id;
end; $$;

-- Bank-in resit tunai
create or replace function public.bank_receipt(p_receipt uuid, p_bank_account uuid, p_date date, p_ref text)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.receipts; v_bank uuid; v_j uuid;
begin
  select * into r from public.receipts where id = p_receipt for update;
  if not found then raise exception 'Resit tidak dijumpai' using errcode = '42501'; end if;
  if not app.has_role(r.organization_id, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh merekod bank-in' using errcode = '42501';
  end if;
  if r.status <> 'sah' or r.method <> 'tunai' then raise exception 'Resit ini sudah dibankkan atau dibatalkan' using errcode = '23514'; end if;
  if p_date < r.receipt_date then raise exception 'Tarikh bank-in tidak boleh sebelum tarikh resit' using errcode = '23514'; end if;
  if p_date > (now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Tarikh bank-in tidak boleh pada masa depan' using errcode = '23514'; end if;
  select id into v_bank from public.accounts where bank_account_id = p_bank_account and organization_id = r.organization_id;
  if v_bank is null then raise exception 'Akaun bank tidak sah' using errcode = '23514'; end if;
  v_j := app.post_journal(r.organization_id, p_date, 'Bank-in resit ' || r.receipt_no, 'bank_in', r.id, jsonb_build_array(
    jsonb_build_object('account', v_bank, 'debit', r.amount),
    jsonb_build_object('account', app.account_id(r.organization_id, 'tunai'), 'credit', r.amount)));
  update public.receipts set status = 'dibankkan', bank_account_id = p_bank_account, banked_on = p_date,
    bank_ref = nullif(trim(p_ref), ''), bank_journal_id = v_j, banked_by = auth.uid() where id = p_receipt;
end; $$;

create or replace function public.cancel_receipt(p_receipt uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.receipts; d date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  select * into r from public.receipts where id = p_receipt for update;
  if not found then raise exception 'Resit tidak dijumpai' using errcode = '42501'; end if;
  if not app.has_role(r.organization_id, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh membatalkan resit' using errcode = '42501';
  end if;
  if r.status = 'dibatalkan' then return; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Nyatakan sebab pembatalan' using errcode = '23514'; end if;
  if r.bank_journal_id is not null then perform app.reverse_journal(r.bank_journal_id, d, trim(p_reason)); end if;
  perform app.reverse_journal(r.journal_id, d, trim(p_reason));
  update public.receipts set status = 'dibatalkan', cancel_reason = trim(p_reason), cancelled_by = auth.uid() where id = p_receipt;
end; $$;

alter table public.receipts enable row level security;
-- Resit mengandungi nama pembayar: hanya peranan kewangan dan Pemeriksa
create policy receipts_select on public.receipts for select to authenticated
  using (app.has_role(organization_id, array['org_admin','chairman','treasurer','auditor']::public.app_role[]));
grant select on public.receipts to authenticated;
revoke insert, update, delete on public.receipts from authenticated, anon;
grant execute on function public.issue_receipt(uuid, date, text, text, text, text, numeric, public.payment_method, text, uuid) to authenticated;
grant execute on function public.bank_receipt(uuid, uuid, date, text) to authenticated;
grant execute on function public.cancel_receipt(uuid, text) to authenticated;
