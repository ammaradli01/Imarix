-- IMARIX — Fasa 1.2d dan 1.3: baki awal, Buku Tunai (BR-KMS 002), import rekod lama,
-- penyata bank dan penyesuaian (BR-KMS 020), data laporan BR-KMS 018 / 019.

-- ---------------------------------------------------------------------------
-- Baki awal (sekali bagi setiap masjid; boleh dibatalkan dan dimasukkan semula)
-- Debit Tunai / Bank, Kredit Dana terkumpul (am) dan Dana amanah (bahagian khas)
-- ---------------------------------------------------------------------------
create or replace function public.set_opening_balance(p_org uuid, p_date date, p_cash numeric, p_banks jsonb, p_restricted numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_lines jsonb := '[]'::jsonb; v_total numeric := 0; b jsonb; v_acc uuid; v_amt numeric; v_j uuid; v_r numeric := coalesce(p_restricted, 0);
begin
  if not app.has_role(p_org, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh memasukkan baki awal' using errcode = '42501';
  end if;
  if exists (select 1 from public.journal_entries where organization_id = p_org and source = 'baki_awal' and status = 'dipos') then
    raise exception 'Baki awal sudah dimasukkan. Batalkan dahulu untuk memasukkan semula.' using errcode = '23514';
  end if;
  if p_date > (now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Tarikh baki awal tidak boleh pada masa depan' using errcode = '23514'; end if;
  if exists (select 1 from public.journal_entries where organization_id = p_org and status = 'dipos' and source not in ('baki_awal','pembalikan') and entry_date < p_date) then
    raise exception 'Sudah ada transaksi sebelum tarikh ini. Pilih tarikh baki awal yang lebih awal.' using errcode = '23514';
  end if;
  if coalesce(p_cash, 0) < 0 or v_r < 0 then raise exception 'Amaun tidak boleh negatif' using errcode = '23514'; end if;
  if coalesce(p_cash, 0) > 0 then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('account', app.account_id(p_org, 'tunai'), 'debit', round(p_cash, 2), 'memo', 'Baki tunai'));
    v_total := v_total + round(p_cash, 2);
  end if;
  for b in select * from jsonb_array_elements(coalesce(p_banks, '[]'::jsonb)) loop
    v_amt := round((b->>'amount')::numeric, 2);
    if v_amt is null or v_amt < 0 then raise exception 'Baki bank tidak sah' using errcode = '23514'; end if;
    select id into v_acc from public.accounts where organization_id = p_org and bank_account_id = (b->>'bank_account_id')::uuid;
    if v_acc is null then raise exception 'Akaun bank tidak sah' using errcode = '23514'; end if;
    if v_amt > 0 then
      v_lines := v_lines || jsonb_build_array(jsonb_build_object('account', v_acc, 'debit', v_amt, 'memo', 'Baki bank'));
      v_total := v_total + v_amt;
    end if;
  end loop;
  if v_total <= 0 then raise exception 'Masukkan sekurang-kurangnya satu baki' using errcode = '23514'; end if;
  if v_r > v_total then raise exception 'Bahagian dana amanah melebihi jumlah baki' using errcode = '23514'; end if;
  if v_total - v_r > 0 then v_lines := v_lines || jsonb_build_array(jsonb_build_object('account', app.account_id(p_org, 'dana_am'), 'credit', v_total - v_r)); end if;
  if v_r > 0 then v_lines := v_lines || jsonb_build_array(jsonb_build_object('account', app.account_id(p_org, 'dana_amanah'), 'credit', v_r)); end if;
  v_j := app.post_journal(p_org, p_date, 'Baki awal', 'baki_awal', null, v_lines);
  return v_j;
end; $$;

create or replace function public.cancel_opening_balance(p_org uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app.has_role(p_org, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh membatalkan baki awal' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Nyatakan sebab' using errcode = '23514'; end if;
  select id into v_id from public.journal_entries where organization_id = p_org and source = 'baki_awal' and status = 'dipos';
  if v_id is null then raise exception 'Tiada baki awal untuk dibatalkan' using errcode = '23514'; end if;
  perform app.reverse_journal(v_id, (select entry_date from public.journal_entries where id = v_id), trim(p_reason));
end; $$;

-- ---------------------------------------------------------------------------
-- Pergerakan tunai/bank bagi setiap catatan (asas Buku Tunai BR-KMS 002)
-- ---------------------------------------------------------------------------
create or replace function public.cash_book(p_org uuid, p_from date, p_to date)
returns table (entry_id uuid, entry_no text, entry_date date, description text, source text, source_id uuid, status public.journal_status,
               cash_delta numeric, bank_delta numeric, counter_key text, counter_name text, br002 text, counter_type public.account_type)
language sql stable security invoker set search_path = '' as $$
  with l as (
    select e.id, e.entry_no, e.entry_date, e.description, e.source, e.source_id, e.status, e.created_at,
           a.key, a.name, a.type, a.br002, a.bank_account_id, jl.debit, jl.credit
      from public.journal_entries e
      join public.journal_lines jl on jl.entry_id = e.id
      join public.accounts a on a.id = jl.account_id
     where e.organization_id = p_org and e.entry_date between p_from and p_to
  ), m as (
    select id,
           sum(case when key = 'tunai' then debit - credit else 0 end) as cash_delta,
           sum(case when bank_account_id is not null then debit - credit else 0 end) as bank_delta
      from l group by id
  ), c as (
    select distinct on (id) id, key, name, br002, type from l
     where key not in ('tunai','panjar') and bank_account_id is null
     order by id, greatest(debit, credit) desc
  )
  select l1.id, l1.entry_no, l1.entry_date, l1.description, l1.source, l1.source_id, l1.status,
         m.cash_delta, m.bank_delta, c.key, c.name, c.br002, c.type
    from (select distinct on (id) * from l order by id) l1
    join m on m.id = l1.id
    left join c on c.id = l1.id
   where m.cash_delta <> 0 or m.bank_delta <> 0
   order by l1.entry_date, l1.created_at, l1.entry_no;
$$;

-- Jumlah terimaan / perbelanjaan mengikut kategori laporan dan bulan (BR-KMS 018 / 019)
create or replace function public.report_totals(p_org uuid, p_from date, p_to date)
returns table (month date, side text, br002 text, br019 text, amount numeric)
language sql stable security invoker set search_path = '' as $$
  -- Hasil: kredit - debit (pembalikan menolak sendiri). Belanja: debit - kredit.
  -- Deposit (liabiliti): terimaan deposit = kredit; pemulangan = debit (dilapor sebagai pelbagai);
  -- pembalikan menolak sisi asalnya.
  select date_trunc('month', e.entry_date)::date,
         case when a.type = 'hasil' then 'T' when a.type = 'belanja' then 'P'
              when e.source = 'pembalikan' then (case when jl.debit > 0 then 'T' else 'P' end)
              when jl.credit > 0 then 'T' else 'P' end,
         case when a.type = 'liabiliti' and ((e.source <> 'pembalikan' and jl.debit > 0) or (e.source = 'pembalikan' and jl.credit > 0)) then 'pelbagai' else a.br002 end,
         case when a.type = 'liabiliti' and ((e.source <> 'pembalikan' and jl.debit > 0) or (e.source = 'pembalikan' and jl.credit > 0)) then 'pelbagai' else a.br019 end,
         sum(case when a.type = 'hasil' then jl.credit - jl.debit
                  when a.type = 'belanja' then jl.debit - jl.credit
                  when e.source = 'pembalikan' then -(jl.credit + jl.debit)
                  else jl.credit + jl.debit end)
    from public.journal_entries e
    join public.journal_lines jl on jl.entry_id = e.id
    join public.accounts a on a.id = jl.account_id
   where e.organization_id = p_org and e.entry_date between p_from and p_to
     and (a.type in ('hasil','belanja') or a.key = 'deposit')
   group by 1, 2, 3, 4;
$$;

-- ---------------------------------------------------------------------------
-- Import rekod lama (sejak tarikh baki awal)
-- p_rows: [{"date":"2026-01-05","ref":"R123","desc":"...","category":"jumaat","direction":"masuk","amount":100.00,"account":"tunai"|"<bank_account uuid>"}]
-- ---------------------------------------------------------------------------
create or replace function public.import_transactions(p_org uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0; v_open date; v_date date; v_amt numeric; v_money uuid; v_cat uuid; v_dir text; v_catkey text; v_desc text; i int := 0;
begin
  if not app.has_role(p_org, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh mengimport rekod' using errcode = '42501';
  end if;
  select min(entry_date) into v_open from public.journal_entries where organization_id = p_org and source = 'baki_awal' and status = 'dipos';
  if v_open is null then raise exception 'Masukkan baki awal dahulu sebelum mengimport rekod lama' using errcode = '23514'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Tiada rekod untuk diimport' using errcode = '23514'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Maksimum 2,000 baris setiap kali' using errcode = '23514'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      v_date := (r->>'date')::date;
      v_amt := round((r->>'amount')::numeric, 2);
    exception when others then
      raise exception 'Baris %: tarikh atau amaun tidak sah', i using errcode = '23514';
    end;
    v_dir := r->>'direction'; v_catkey := r->>'category'; v_desc := trim(coalesce(r->>'desc', ''));
    if v_date < v_open then raise exception 'Baris %: tarikh sebelum baki awal (%)', i, v_open using errcode = '23514'; end if;
    if v_date > (now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Baris %: tarikh pada masa depan', i using errcode = '23514'; end if;
    if v_amt is null or v_amt <= 0 then raise exception 'Baris %: amaun mesti lebih daripada 0', i using errcode = '23514'; end if;
    if char_length(v_desc) < 2 then raise exception 'Baris %: butiran kosong', i using errcode = '23514'; end if;
    if v_dir = 'masuk' then
      if not (v_catkey = any(array['jumaat'] || app.receipt_categories())) then raise exception 'Baris %: kategori terimaan "%" tidak dikenali', i, v_catkey using errcode = '23514'; end if;
    elsif v_dir = 'keluar' then
      if not (v_catkey = any(app.voucher_categories())) then raise exception 'Baris %: kategori perbelanjaan "%" tidak dikenali', i, v_catkey using errcode = '23514'; end if;
    else
      raise exception 'Baris %: arah mesti "masuk" atau "keluar"', i using errcode = '23514';
    end if;
    if coalesce(r->>'account', 'tunai') = 'tunai' then
      v_money := app.account_id(p_org, 'tunai');
    else
      select id into v_money from public.accounts where organization_id = p_org and bank_account_id = (r->>'account')::uuid;
      if v_money is null then raise exception 'Baris %: akaun bank tidak sah', i using errcode = '23514'; end if;
    end if;
    v_cat := app.account_id(p_org, v_catkey);
    perform app.post_journal(p_org, v_date,
      left(coalesce(nullif(trim(r->>'ref'), '') || ': ', '') || v_desc, 300), 'import', null,
      case when v_dir = 'masuk'
        then jsonb_build_array(jsonb_build_object('account', v_money, 'debit', v_amt), jsonb_build_object('account', v_cat, 'credit', v_amt))
        else jsonb_build_array(jsonb_build_object('account', v_cat, 'debit', v_amt), jsonb_build_object('account', v_money, 'credit', v_amt)) end);
    n := n + 1;
  end loop;
  insert into public.audit_logs (organization_id, actor_id, action, entity, entity_id, new_data)
  values (p_org, auth.uid(), 'IMPORT', 'journal_entries', null, jsonb_build_object('rows', n));
  return n;
end; $$;

-- ---------------------------------------------------------------------------
-- Penyata bank dan penyesuaian (BR-KMS 020)
-- ---------------------------------------------------------------------------
create table public.bank_statements (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  bank_account_id  uuid not null references public.bank_accounts(id) on delete cascade,
  period_end       date not null,
  opening_balance  numeric(14,2),
  closing_balance  numeric(14,2) not null,
  file_name        text check (char_length(file_name) <= 200),
  created_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (bank_account_id, period_end)
);

create table public.bank_statement_lines (
  id               uuid primary key default gen_random_uuid(),
  statement_id     uuid not null references public.bank_statements(id) on delete cascade,
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  line_date        date not null,
  description      text not null check (char_length(description) <= 300),
  money_in         numeric(14,2) not null default 0 check (money_in >= 0),
  money_out        numeric(14,2) not null default 0 check (money_out >= 0),
  suggested        text,                                     -- cadangan kategori (kunci akaun)
  matched_line_id  uuid unique references public.journal_lines(id) on delete set null,
  check ((money_in > 0) <> (money_out > 0))
);
create index bank_statement_lines_stmt on public.bank_statement_lines (statement_id, line_date);

create trigger bank_statements_audit after insert or update or delete on public.bank_statements for each row execute function app.audit_row();

-- Padanan automatik: amaun dan arah sama, tarikh dalam ±7 hari, belum dipadankan
create or replace function app.auto_match_statement(p_statement uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare s public.bank_statements; v_acc uuid; l record; v_match uuid; n int := 0;
begin
  select * into s from public.bank_statements where id = p_statement;
  select id into v_acc from public.accounts where bank_account_id = s.bank_account_id;
  for l in select * from public.bank_statement_lines where statement_id = p_statement and matched_line_id is null order by line_date loop
    select jl.id into v_match
      from public.journal_lines jl join public.journal_entries e on e.id = jl.entry_id
     where jl.account_id = v_acc and e.status = 'dipos'
       and ((l.money_in > 0 and jl.debit = l.money_in) or (l.money_out > 0 and jl.credit = l.money_out))
       and e.entry_date between l.line_date - 7 and l.line_date + 7
       and not exists (select 1 from public.bank_statement_lines x where x.matched_line_id = jl.id)
     order by abs(e.entry_date - l.line_date), e.entry_date
     limit 1;
    if v_match is not null then
      update public.bank_statement_lines set matched_line_id = v_match where id = l.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end; $$;

create or replace function public.import_bank_statement(p_org uuid, p_bank_account uuid, p_period_end date, p_opening numeric, p_closing numeric, p_file text, p_lines jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; r jsonb; i int := 0;
begin
  if not app.has_role(p_org, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh memuat naik penyata bank' using errcode = '42501';
  end if;
  if not exists (select 1 from public.bank_accounts where id = p_bank_account and organization_id = p_org) then
    raise exception 'Akaun bank tidak sah' using errcode = '23514';
  end if;
  if p_closing is null then raise exception 'Masukkan baki akhir penyata' using errcode = '23514'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 3000 then raise exception 'Baris penyata tidak sah (maksimum 3,000)' using errcode = '23514'; end if;
  insert into public.bank_statements (organization_id, bank_account_id, period_end, opening_balance, closing_balance, file_name, created_by)
  values (p_org, p_bank_account, p_period_end, p_opening, p_closing, left(p_file, 200), auth.uid())
  on conflict (bank_account_id, period_end) do nothing returning id into v_id;
  if v_id is null then raise exception 'Penyata untuk akaun dan tarikh akhir ini sudah dimuat naik. Padam dahulu untuk muat naik semula.' using errcode = '23514'; end if;
  for r in select * from jsonb_array_elements(p_lines) loop
    i := i + 1;
    begin
      insert into public.bank_statement_lines (statement_id, organization_id, line_date, description, money_in, money_out, suggested)
      values (v_id, p_org, (r->>'date')::date, left(coalesce(r->>'desc', ''), 300),
              round(coalesce((r->>'in')::numeric, 0), 2), round(coalesce((r->>'out')::numeric, 0), 2), nullif(r->>'suggested', ''));
    exception when others then
      raise exception 'Baris penyata %: data tidak sah', i using errcode = '23514';
    end;
  end loop;
  perform app.auto_match_statement(v_id);
  return v_id;
end; $$;

create or replace function public.rematch_bank_statement(p_statement uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.bank_statements where id = p_statement;
  if v_org is null or not app.has_role(v_org, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Tiada kebenaran' using errcode = '42501';
  end if;
  return app.auto_match_statement(p_statement);
end; $$;

create or replace function public.delete_bank_statement(p_statement uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.bank_statements where id = p_statement;
  if v_org is null or not app.has_role(v_org, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Tiada kebenaran' using errcode = '42501';
  end if;
  delete from public.bank_statements where id = p_statement;
end; $$;

alter table public.bank_statements enable row level security;
alter table public.bank_statement_lines enable row level security;
create policy bank_statements_select on public.bank_statements for select to authenticated
  using (app.has_role(organization_id, array['org_admin','chairman','treasurer','auditor']::public.app_role[]));
create policy bank_statement_lines_select on public.bank_statement_lines for select to authenticated
  using (app.has_role(organization_id, array['org_admin','chairman','treasurer','auditor']::public.app_role[]));
grant select on public.bank_statements, public.bank_statement_lines to authenticated;
revoke insert, update, delete on public.bank_statements, public.bank_statement_lines from authenticated, anon;

grant execute on function public.set_opening_balance(uuid, date, numeric, jsonb, numeric) to authenticated;
grant execute on function public.cancel_opening_balance(uuid, text) to authenticated;
grant execute on function public.cash_book(uuid, date, date) to authenticated;
grant execute on function public.report_totals(uuid, date, date) to authenticated;
grant execute on function public.import_transactions(uuid, jsonb) to authenticated;
grant execute on function public.import_bank_statement(uuid, uuid, date, numeric, numeric, text, jsonb) to authenticated;
grant execute on function public.rematch_bank_statement(uuid) to authenticated;
grant execute on function public.delete_bank_statement(uuid) to authenticated;
revoke all on function app.auto_match_statement(uuid) from public;
