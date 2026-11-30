-- IMARIX — Fasa 1.2 bahagian 1: carta akaun, lejar double-entry, kutipan (BR-KMS 003)
--
-- Prinsip:
-- * Wang disimpan sebagai numeric(14,2), bukan float.
-- * Setiap catatan jurnal mesti seimbang (jumlah debit = jumlah kredit), disemak pada akhir transaksi.
-- * Catatan yang telah dipos tidak boleh diubah atau dipadam. Pembetulan dibuat dengan catatan pembalikan.
-- * Pengguna tidak boleh menulis terus ke jadual kewangan. Semua tulisan melalui fungsi SECURITY DEFINER
--   yang menyemak peranan, mengira jumlah di pelayan dan memos jurnal.

-- ---------------------------------------------------------------------------
-- Penomboran dokumen (KT-2026-0001, JE-2026-00001) mengikut masjid dan tahun
-- ---------------------------------------------------------------------------
create table app.doc_counters (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  doc_type        text not null,
  year            int  not null,
  last_no         int  not null default 0,
  primary key (organization_id, doc_type, year)
);
alter table app.doc_counters enable row level security;

create or replace function app.next_doc_no(p_org uuid, p_type text, p_date date, p_width int default 4)
returns text language plpgsql security definer set search_path = '' as $$
declare v int; y int := extract(year from p_date)::int;
begin
  insert into app.doc_counters (organization_id, doc_type, year, last_no) values (p_org, p_type, y, 1)
  on conflict (organization_id, doc_type, year) do update set last_no = app.doc_counters.last_no + 1
  returning last_no into v;
  return p_type || '-' || y || '-' || lpad(v::text, p_width, '0');
end; $$;

-- ---------------------------------------------------------------------------
-- Carta akaun
-- ---------------------------------------------------------------------------
create type public.account_type as enum ('aset', 'liabiliti', 'dana', 'hasil', 'belanja');

create table public.accounts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code            text not null check (code ~ '^[0-9]{4}$'),
  key             text not null check (key ~ '^[a-z0-9_]{2,40}$'),   -- kunci stabil untuk kod aplikasi
  name            text not null check (char_length(name) between 2 and 120),
  type            public.account_type not null,
  br002           text,   -- lajur Buku Tunai / Laporan BR-KMS 002, 018
  br019           text,   -- kepala Penyata Kewangan Tahunan BR-KMS 019
  restricted      boolean not null default false,                 -- dana amanah / khas
  bank_account_id uuid unique references public.bank_accounts(id) on delete set null,
  is_system       boolean not null default true,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  unique (organization_id, code),
  unique (organization_id, key)
);
comment on table public.accounts is 'Carta akaun setiap masjid. Akaun sistem dicipta automatik; akaun bank dicipta bagi setiap akaun bank masjid.';

-- Akaun lalai (kategori ikut prototaip: KT/KP ke HT2/HP2 dan HT9/HP9)
create or replace function app.seed_accounts(p_org uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.accounts (organization_id, code, key, name, type, br002, br019, restricted) values
    (p_org,'1000','tunai','Tunai di tangan','aset',null,null,false),
    (p_org,'1010','panjar','Panjar wang runcit','aset',null,null,false),
    (p_org,'2100','deposit','Deposit diterima','liabiliti','deposit','deposit',false),
    (p_org,'3000','dana_am','Dana terkumpul','dana',null,null,false),
    (p_org,'3100','dana_amanah','Dana amanah (khas)','dana',null,null,true),
    (p_org,'4010','jumaat','Kutipan Jumaat','hasil','am','am',false),
    (p_org,'4020','harian','Derma am / kutipan harian','hasil','am','am',false),
    (p_org,'4030','raya','Kutipan Hari Raya','hasil','am','am',false),
    (p_org,'4040','korporat','Sumbangan agensi / korporat','hasil','am','am',false),
    (p_org,'4050','tahlil','Tahlil dan doa selamat','hasil','am','am',false),
    (p_org,'4060','aktiviti','Aktiviti dan pengimarahan','hasil','am','am',false),
    (p_org,'4100','khas','Sumbangan khas (amanah)','hasil','khas','khas',true),
    (p_org,'4200','sewa','Hasil sewaan / penjanaan ekonomi','hasil','sewa','sewa',false),
    (p_org,'4300','elaun','Terimaan sumbangan elaun','hasil','lain','elaun',false),
    (p_org,'4400','labur','Hibah pelaburan','hasil','labur','labur',false),
    (p_org,'4500','hibah','Hibah bank','hasil','hibah','hibah',false),
    (p_org,'4900','lain','Lain-lain terimaan','hasil','lain','lain',false),
    (p_org,'5010','utiliti','Utiliti','belanja','pentadbiran','pentadbiran',false),
    (p_org,'5020','pejabat','Pengurusan pejabat dan perkhidmatan','belanja','pentadbiran','pentadbiran',false),
    (p_org,'5030','emolumen','Elaun dan emolumen','belanja','pentadbiran','sdm',false),
    (p_org,'5040','keraian','Kebajikan dan keraian','belanja','pentadbiran','sdm',false),
    (p_org,'5050','selenggara','Pembangunan dan penyelenggaraan','belanja','pembangunan','pembangunan',false),
    (p_org,'5060','dakwah','Dakwah dan pengimarahan','belanja','dakwah','dakwah',false),
    (p_org,'5070','sosial','Khidmat sosial dan kemasyarakatan','belanja','sosial','sosial',false),
    (p_org,'5080','aset','Pembelian aset','belanja','pembangunan','aset',false),
    (p_org,'5090','ekonomi','Penjanaan ekonomi','belanja','ekonomi','pelbagai',false),
    (p_org,'5100','khas_belanja','Perbelanjaan khas (amanah)','belanja','pelbagai','khas',true),
    (p_org,'5900','pelbagai','Pelbagai','belanja','pelbagai','pelbagai',false)
  on conflict do nothing;
$$;

-- Akaun lejar untuk setiap akaun bank masjid (1100, 1101, ...)
create or replace function app.bank_ledger_account()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_code int;
begin
  if tg_op = 'INSERT' then
    select coalesce(max(code::int), 1099) + 1 into v_code
      from public.accounts where organization_id = new.organization_id and code between '1100' and '1199';
    insert into public.accounts (organization_id, code, key, name, type, bank_account_id)
    values (new.organization_id, v_code::text, 'bank_' || replace(left(new.id::text, 8), '-', ''),
            'Bank: ' || new.bank_name || ' ' || right(regexp_replace(new.account_no, '[^0-9]', '', 'g'), 4), 'aset', new.id);
  elsif tg_op = 'UPDATE' then
    update public.accounts set name = 'Bank: ' || new.bank_name || ' ' || right(regexp_replace(new.account_no, '[^0-9]', '', 'g'), 4)
     where bank_account_id = new.id;
  end if;
  return new;
end; $$;
create trigger bank_accounts_ledger after insert or update of bank_name, account_no on public.bank_accounts
  for each row execute function app.bank_ledger_account();

create or replace function app.org_seed_accounts()
returns trigger language plpgsql security definer set search_path = '' as $$
begin perform app.seed_accounts(new.id); return new; end; $$;
create trigger organizations_seed_accounts after insert on public.organizations
  for each row execute function app.org_seed_accounts();

-- Isi untuk masjid dan akaun bank sedia ada
select app.seed_accounts(id) from public.organizations;
do $$ declare b record; v_code int;
begin
  for b in select * from public.bank_accounts order by created_at loop
    select coalesce(max(code::int), 1099) + 1 into v_code from public.accounts where organization_id = b.organization_id and code between '1100' and '1199';
    insert into public.accounts (organization_id, code, key, name, type, bank_account_id)
    values (b.organization_id, v_code::text, 'bank_' || replace(left(b.id::text, 8), '-', ''),
            'Bank: ' || b.bank_name || ' ' || right(regexp_replace(b.account_no, '[^0-9]', '', 'g'), 4), 'aset', b.id)
    on conflict do nothing;
  end loop;
end $$;

create or replace function app.account_id(p_org uuid, p_key text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.accounts where organization_id = p_org and key = p_key;
$$;

-- ---------------------------------------------------------------------------
-- Jurnal
-- ---------------------------------------------------------------------------
create type public.journal_status as enum ('dipos', 'dibalikkan');

create table public.journal_entries (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  entry_no        text not null,
  entry_date      date not null,
  description     text not null check (char_length(description) between 2 and 300),
  source          text not null,            -- kutipan, bank_in, pembalikan, ...
  source_id       uuid,
  status          public.journal_status not null default 'dipos',
  reversal_of     uuid references public.journal_entries(id),
  reversed_by     uuid references public.journal_entries(id),
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (organization_id, entry_no)
);
create index journal_entries_org_date on public.journal_entries (organization_id, entry_date);
create index journal_entries_source on public.journal_entries (source_id);

create table public.journal_lines (
  id              uuid primary key default gen_random_uuid(),
  entry_id        uuid not null references public.journal_entries(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  account_id      uuid not null references public.accounts(id) on delete restrict,
  debit           numeric(14,2) not null default 0 check (debit >= 0),
  credit          numeric(14,2) not null default 0 check (credit >= 0),
  memo            text check (char_length(memo) <= 200),
  check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);
create index journal_lines_entry on public.journal_lines (entry_id);
create index journal_lines_org_account on public.journal_lines (organization_id, account_id);

-- Seimbang: disemak pada akhir transaksi
create or replace function app.check_journal_balanced()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_entry uuid := coalesce(new.entry_id, old.entry_id); d numeric; c numeric; n int;
begin
  select coalesce(sum(debit),0), coalesce(sum(credit),0), count(*) into d, c, n from public.journal_lines where entry_id = v_entry;
  if n < 2 or d <> c or d = 0 then
    raise exception 'Jurnal tidak seimbang (debit %, kredit %)', d, c using errcode = '23514';
  end if;
  return null;
end; $$;
create constraint trigger journal_lines_balanced after insert on public.journal_lines
  deferrable initially deferred for each row execute function app.check_journal_balanced();

-- Baris jurnal mesti milik masjid yang sama dengan catatan dan akaun
create or replace function app.check_journal_line_org()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.journal_entries e where e.id = new.entry_id and e.organization_id = new.organization_id)
     or not exists (select 1 from public.accounts a where a.id = new.account_id and a.organization_id = new.organization_id) then
    raise exception 'Akaun atau catatan bukan milik masjid ini' using errcode = '42501';
  end if;
  return new;
end; $$;
create trigger journal_lines_org before insert on public.journal_lines for each row execute function app.check_journal_line_org();

-- Tidak boleh diubah / dipadam
create or replace function app.journal_immutable()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'Catatan jurnal tidak boleh dipadam. Gunakan pembalikan.' using errcode = '42501'; end if;
  if tg_table_name = 'journal_lines' then raise exception 'Baris jurnal tidak boleh diubah. Gunakan pembalikan.' using errcode = '42501'; end if;
  -- journal_entries: hanya status -> dibalikkan dan reversed_by boleh berubah
  if (new.organization_id, new.entry_no, new.entry_date, new.description, new.source, new.source_id, new.reversal_of, new.created_by, new.created_at)
     is distinct from (old.organization_id, old.entry_no, old.entry_date, old.description, old.source, old.source_id, old.reversal_of, old.created_by, old.created_at)
     or not (old.status = 'dipos' and new.status = 'dibalikkan' and new.reversed_by is not null and old.reversed_by is null) then
    raise exception 'Catatan jurnal tidak boleh diubah. Gunakan pembalikan.' using errcode = '42501';
  end if;
  return new;
end; $$;
create trigger journal_entries_immutable before update or delete on public.journal_entries for each row execute function app.journal_immutable();
create trigger journal_lines_immutable before update or delete on public.journal_lines for each row execute function app.journal_immutable();

-- Pos jurnal: p_lines = [{"account":"<uuid>","debit":100.00,"credit":0,"memo":"..."}]
create or replace function app.post_journal(p_org uuid, p_date date, p_desc text, p_source text, p_source_id uuid, p_lines jsonb, p_reversal_of uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; l jsonb; d numeric; c numeric; n int;
begin
  select coalesce(sum(coalesce((x->>'debit')::numeric,0)),0), coalesce(sum(coalesce((x->>'credit')::numeric,0)),0), count(*)
    into d, c, n from jsonb_array_elements(p_lines) x;
  if n < 2 or d <> c or d <= 0 then
    raise exception 'Jurnal tidak seimbang (debit %, kredit %)', d, c using errcode = '23514';
  end if;
  insert into public.journal_entries (organization_id, entry_no, entry_date, description, source, source_id, reversal_of, created_by)
  values (p_org, app.next_doc_no(p_org, 'JE', p_date, 5), p_date, p_desc, p_source, p_source_id, p_reversal_of, auth.uid())
  returning id into v_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    insert into public.journal_lines (entry_id, organization_id, account_id, debit, credit, memo)
    values (v_id, p_org, (l->>'account')::uuid, coalesce((l->>'debit')::numeric, 0), coalesce((l->>'credit')::numeric, 0), l->>'memo');
  end loop;
  return v_id;
end; $$;

-- Balikkan satu catatan: catatan baharu dengan debit/kredit bertukar
create or replace function app.reverse_journal(p_entry uuid, p_date date, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.journal_entries; v_id uuid; v_lines jsonb;
begin
  select * into e from public.journal_entries where id = p_entry for update;
  if e.status <> 'dipos' then return null; end if;
  select jsonb_agg(jsonb_build_object('account', account_id, 'debit', credit, 'credit', debit, 'memo', memo)) into v_lines
    from public.journal_lines where entry_id = p_entry;
  v_id := app.post_journal(e.organization_id, greatest(p_date, e.entry_date), 'Pembalikan ' || e.entry_no || ': ' || p_reason, 'pembalikan', e.source_id, v_lines, e.id);
  update public.journal_entries set status = 'dibalikkan', reversed_by = v_id where id = p_entry;
  return v_id;
end; $$;

-- ---------------------------------------------------------------------------
-- Kutipan (BR-KMS 003)
-- ---------------------------------------------------------------------------
create type public.collection_status as enum ('direkod', 'dibankkan', 'dibatalkan');

create table public.collections (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  collection_no    text not null,
  collection_date  date not null,
  kind             text not null check (kind in ('jumaat','harian','raya','tahlil','aktiviti','khas')),
  source_label     text check (char_length(source_label) <= 120),   -- cth. "Tabung utama", "Tabung pembangunan"
  denominations    jsonb not null,
  total            numeric(14,2) not null check (total > 0),
  counters         text[] not null,
  note             text check (char_length(note) <= 500),
  status           public.collection_status not null default 'direkod',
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
  unique (organization_id, collection_no)
);
create index collections_org_date on public.collections (organization_id, collection_date desc);

create trigger collections_touch before update on public.collections for each row execute function app.touch_updated_at();
create trigger collections_freeze_org before update on public.collections for each row execute function app.freeze_org_id();
create trigger collections_audit after insert or update or delete on public.collections for each row execute function app.audit_row();
create or replace function app.no_delete()
returns trigger language plpgsql as $$
begin raise exception 'Rekod kewangan tidak boleh dipadam. Gunakan Batalkan.' using errcode = '42501'; end; $$;
create trigger collections_no_delete before delete on public.collections for each row execute function app.no_delete();

-- Denominasi yang dibenarkan (RM)
create or replace function app.denom_total(p jsonb)
returns numeric language plpgsql immutable as $$
declare k text; v jsonb; n int; t numeric := 0;
begin
  if jsonb_typeof(p) <> 'object' then raise exception 'Denominasi tidak sah' using errcode = '23514'; end if;
  for k, v in select * from jsonb_each(p) loop
    if k not in ('100','50','20','10','5','1','0.50','0.20','0.10','0.05') then
      raise exception 'Denominasi % tidak dikenali', k using errcode = '23514';
    end if;
    if jsonb_typeof(v) <> 'number' then raise exception 'Bilangan tidak sah' using errcode = '23514'; end if;
    n := (v #>> '{}')::numeric;
    if n < 0 or n <> trunc(n) or n > 100000 then raise exception 'Bilangan wang mesti nombor bulat 0–100000' using errcode = '23514'; end if;
    t := t + n * k::numeric;
  end loop;
  return round(t, 2);
end; $$;

create or replace function public.record_collection(
  p_org uuid, p_date date, p_kind text, p_source_label text, p_denominations jsonb, p_counters text[], p_note text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_total numeric; v_no text; v_j uuid; v_counters text[]; v_kind_name text;
begin
  if not app.has_role(p_org, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh merekod kutipan' using errcode = '42501';
  end if;
  if p_date > (now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Tarikh kutipan tidak boleh pada masa depan' using errcode = '23514'; end if;
  if p_kind not in ('jumaat','harian','raya','tahlil','aktiviti','khas') then raise exception 'Jenis kutipan tidak sah' using errcode = '23514'; end if;
  select array_agg(distinct trim(c)) into v_counters from unnest(p_counters) c where trim(c) <> '';
  if coalesce(array_length(v_counters, 1), 0) < 3 then
    raise exception 'Kutipan mesti dikira oleh sekurang-kurangnya 3 orang (BR-KMS 003)' using errcode = '23514';
  end if;
  v_total := app.denom_total(p_denominations);
  if v_total <= 0 then raise exception 'Jumlah kutipan mesti lebih daripada RM0' using errcode = '23514'; end if;
  v_no := app.next_doc_no(p_org, 'KT', p_date);
  select name into v_kind_name from public.accounts where organization_id = p_org and key = p_kind;
  v_j := app.post_journal(p_org, p_date, v_kind_name || ' ' || v_no, 'kutipan', v_id, jsonb_build_array(
    jsonb_build_object('account', app.account_id(p_org, 'tunai'), 'debit', v_total),
    jsonb_build_object('account', app.account_id(p_org, p_kind), 'credit', v_total)));
  insert into public.collections (id, organization_id, collection_no, collection_date, kind, source_label, denominations, total, counters, note, journal_id, created_by)
  values (v_id, p_org, v_no, p_date, p_kind, nullif(trim(p_source_label), ''), p_denominations, v_total, v_counters, nullif(trim(p_note), ''), v_j, auth.uid());
  return v_id;
end; $$;

create or replace function public.bank_collection(p_collection uuid, p_bank_account uuid, p_date date, p_ref text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.collections; v_bank uuid; v_j uuid;
begin
  select * into c from public.collections where id = p_collection for update;
  if not found then raise exception 'Kutipan tidak dijumpai' using errcode = '42501'; end if;
  if not app.has_role(c.organization_id, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh merekod bank-in' using errcode = '42501';
  end if;
  if c.status <> 'direkod' then raise exception 'Kutipan ini sudah dibankkan atau dibatalkan' using errcode = '23514'; end if;
  if p_date < c.collection_date then raise exception 'Tarikh bank-in tidak boleh sebelum tarikh kutipan' using errcode = '23514'; end if;
  if p_date > (now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Tarikh bank-in tidak boleh pada masa depan' using errcode = '23514'; end if;
  select id into v_bank from public.accounts where bank_account_id = p_bank_account and organization_id = c.organization_id;
  if v_bank is null then raise exception 'Akaun bank tidak sah' using errcode = '23514'; end if;
  v_j := app.post_journal(c.organization_id, p_date, 'Bank-in kutipan ' || c.collection_no, 'bank_in', c.id, jsonb_build_array(
    jsonb_build_object('account', v_bank, 'debit', c.total),
    jsonb_build_object('account', app.account_id(c.organization_id, 'tunai'), 'credit', c.total)));
  update public.collections set status = 'dibankkan', bank_account_id = p_bank_account, banked_on = p_date,
    bank_ref = nullif(trim(p_ref), ''), bank_journal_id = v_j, banked_by = auth.uid() where id = p_collection;
end; $$;

create or replace function public.cancel_collection(p_collection uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.collections; d date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  select * into c from public.collections where id = p_collection for update;
  if not found then raise exception 'Kutipan tidak dijumpai' using errcode = '42501'; end if;
  if not app.has_role(c.organization_id, array['org_admin','treasurer']::public.app_role[]) then
    raise exception 'Hanya Bendahari atau Pentadbir boleh membatalkan kutipan' using errcode = '42501';
  end if;
  if c.status = 'dibatalkan' then return; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Nyatakan sebab pembatalan' using errcode = '23514'; end if;
  if c.bank_journal_id is not null then perform app.reverse_journal(c.bank_journal_id, d, trim(p_reason)); end if;
  perform app.reverse_journal(c.journal_id, d, trim(p_reason));
  update public.collections set status = 'dibatalkan', cancel_reason = trim(p_reason), cancelled_by = auth.uid() where id = p_collection;
end; $$;

-- Baki setiap akaun (ikut RLS pemanggil)
create or replace function public.account_balances(p_org uuid, p_to date default null)
returns table (account_id uuid, code text, key text, name text, type public.account_type, debit numeric, credit numeric, balance numeric)
language sql stable security invoker set search_path = '' as $$
  select a.id, a.code, a.key, a.name, a.type, coalesce(sum(l.debit),0), coalesce(sum(l.credit),0),
         case when a.type in ('aset','belanja') then coalesce(sum(l.debit),0) - coalesce(sum(l.credit),0)
              else coalesce(sum(l.credit),0) - coalesce(sum(l.debit),0) end
    from public.accounts a
    left join public.journal_lines l on l.account_id = a.id
    left join public.journal_entries e on e.id = l.entry_id
   where a.organization_id = p_org and (p_to is null or e.entry_date is null or e.entry_date <= p_to)
   group by a.id order by a.code;
$$;

-- ---------------------------------------------------------------------------
-- RLS dan kebenaran
-- ---------------------------------------------------------------------------
alter table public.accounts enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;
alter table public.collections enable row level security;

create policy accounts_select on public.accounts for select to authenticated using (app.is_member(organization_id));
create policy journal_entries_select on public.journal_entries for select to authenticated
  using (app.has_role(organization_id, array['org_admin','chairman','treasurer','auditor']::public.app_role[]));
create policy journal_lines_select on public.journal_lines for select to authenticated
  using (app.has_role(organization_id, array['org_admin','chairman','treasurer','auditor']::public.app_role[]));
create policy collections_select on public.collections for select to authenticated using (app.is_member(organization_id));

grant select on public.accounts, public.journal_entries, public.journal_lines, public.collections to authenticated;
revoke insert, update, delete on public.accounts, public.journal_entries, public.journal_lines, public.collections from authenticated, anon;

revoke all on function app.post_journal(uuid, date, text, text, uuid, jsonb, uuid) from public;
revoke all on function app.reverse_journal(uuid, date, text) from public;
revoke all on function app.next_doc_no(uuid, text, date, int) from public;
grant execute on function public.record_collection(uuid, date, text, text, jsonb, text[], text) to authenticated;
grant execute on function public.bank_collection(uuid, uuid, date, text) to authenticated;
grant execute on function public.cancel_collection(uuid, text) to authenticated;
grant execute on function public.account_balances(uuid, date) to authenticated;
