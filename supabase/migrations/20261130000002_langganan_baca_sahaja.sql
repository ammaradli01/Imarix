-- IMARIX — Langganan tamat: baca sahaja untuk kewangan
-- Keputusan pemilik produk (30 Nov 2026): selepas langganan atau percubaan tamat, masjid masih boleh
-- melihat, mencetak dan memuat turun rekod, tetapi tidak boleh merekod transaksi kewangan baharu
-- sehingga langganan disambung. Notifikasi dipaparkan 7 hari sebelum tamat.
--
-- Sekatan dibuat pada jurnal: setiap tindakan kewangan (kutipan, bank-in, pembatalan, dan modul
-- kewangan akan datang) memos jurnal, jadi satu semakan di sini meliputi semuanya.

create or replace function app.require_active_subscription()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(app.subscription_state(new.organization_id)::text, 'tamat') not in ('percubaan', 'aktif') then
    raise exception 'Langganan masjid ini telah tamat. Rekod kewangan baharu tidak dibenarkan sehingga langganan disambung.'
      using errcode = 'P0001';
  end if;
  return new;
end; $$;

create trigger journal_entries_require_subscription before insert on public.journal_entries
  for each row execute function app.require_active_subscription();
