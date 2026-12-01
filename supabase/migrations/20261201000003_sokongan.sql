-- IMARIX — Fasa 1.4: Lapor masalah dan log ralat aplikasi
-- * Pengguna boleh melapor masalah dari mana-mana halaman. Pentadbir platform melihatnya di Panel Pentadbir.
-- * Ralat pelayar/pelayan dicatat (tanpa data peribadi selain id pengguna) untuk dikesan sebelum masjid mengadu.

create type public.ticket_status as enum ('baharu', 'dalam_tindakan', 'selesai');

create table public.support_tickets (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid references public.organizations(id) on delete set null,
  user_id          uuid references auth.users(id) on delete set null,
  email            text,
  page             text check (char_length(page) <= 300),
  message          text not null check (char_length(message) between 5 and 2000),
  user_agent       text check (char_length(user_agent) <= 300),
  status           public.ticket_status not null default 'baharu',
  admin_note       text check (char_length(admin_note) <= 1000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index support_tickets_created on public.support_tickets (created_at desc);
create trigger support_tickets_touch before update on public.support_tickets for each row execute function app.touch_updated_at();

create table public.app_errors (
  id          bigint generated always as identity primary key,
  user_id     uuid,
  page        text check (char_length(page) <= 300),
  message     text not null check (char_length(message) <= 1000),
  digest      text check (char_length(digest) <= 100),
  stack       text check (char_length(stack) <= 4000),
  user_agent  text check (char_length(user_agent) <= 300),
  created_at  timestamptz not null default now()
);
create index app_errors_created on public.app_errors (created_at desc);

-- Lapor masalah (pengguna yang log masuk)
create or replace function public.report_issue(p_org uuid, p_page text, p_message text, p_user_agent text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'Perlu log masuk' using errcode = '42501'; end if;
  if p_org is not null and not app.is_member(p_org) then p_org := null; end if;
  if char_length(trim(coalesce(p_message, ''))) < 5 then raise exception 'Terangkan masalah (sekurang-kurangnya 5 aksara)' using errcode = '23514'; end if;
  if (select count(*) from public.support_tickets where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Terlalu banyak laporan dalam sejam. Sila cuba sebentar lagi.' using errcode = '23514';
  end if;
  select email into v_email from auth.users where id = auth.uid();
  insert into public.support_tickets (organization_id, user_id, email, page, message, user_agent)
  values (p_org, auth.uid(), v_email, left(p_page, 300), left(trim(p_message), 2000), left(p_user_agent, 300))
  returning id into v_id;
  return v_id;
end; $$;

-- Catat ralat (boleh dipanggil tanpa log masuk; dihadkan supaya tidak disalah guna)
create or replace function public.log_client_error(p_page text, p_message text, p_digest text, p_stack text, p_user_agent text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.app_errors where created_at > now() - interval '1 minute') >= 60 then return; end if;
  insert into public.app_errors (user_id, page, message, digest, stack, user_agent)
  values (auth.uid(), left(p_page, 300), left(coalesce(p_message, '(tiada mesej)'), 1000), left(p_digest, 100), left(p_stack, 4000), left(p_user_agent, 300));
  delete from public.app_errors where created_at < now() - interval '90 days';
end; $$;

-- Pentadbir platform
create or replace function public.admin_tickets()
returns setof public.support_tickets language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'Hanya pentadbir platform' using errcode = '42501'; end if;
  return query select * from public.support_tickets order by (status = 'selesai'), created_at desc limit 200;
end; $$;

create or replace function public.admin_errors()
returns setof public.app_errors language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'Hanya pentadbir platform' using errcode = '42501'; end if;
  return query select * from public.app_errors order by created_at desc limit 100;
end; $$;

create or replace function public.admin_update_ticket(p_ticket uuid, p_status public.ticket_status, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'Hanya pentadbir platform' using errcode = '42501'; end if;
  update public.support_tickets set status = p_status, admin_note = nullif(trim(p_note), '') where id = p_ticket;
end; $$;

-- Pemeriksaan kesihatan untuk UptimeRobot (tidak mendedahkan data)
create or replace function public.health_check()
returns text language sql stable security definer set search_path = '' as $$ select 'ok'::text; $$;

alter table public.support_tickets enable row level security;
alter table public.app_errors enable row level security;
-- Pengguna melihat laporan sendiri sahaja
create policy support_tickets_own on public.support_tickets for select to authenticated using (user_id = auth.uid());
grant select on public.support_tickets to authenticated;
revoke insert, update, delete on public.support_tickets, public.app_errors from authenticated, anon;

grant execute on function public.report_issue(uuid, text, text, text) to authenticated;
grant execute on function public.log_client_error(text, text, text, text, text) to authenticated, anon;
grant execute on function public.admin_tickets() to authenticated;
grant execute on function public.admin_errors() to authenticated;
grant execute on function public.admin_update_ticket(uuid, public.ticket_status, text) to authenticated;
grant execute on function public.health_check() to anon, authenticated;
