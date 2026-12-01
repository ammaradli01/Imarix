-- Ujian pengasingan tenant, peranan dan log audit.
\set ON_ERROR_STOP on
create temp table _r (n serial, ok boolean, name text);
grant all on _r, _r_n_seq to authenticated, anon;
\o /dev/null
create or replace function pg_temp.ok(b boolean, msg text) returns void language sql as $$ insert into _r(ok,name) values (coalesce(b,false), msg) $$;
create or replace function pg_temp.fails(q text, msg text) returns void language plpgsql as $$
begin
  begin execute q; insert into _r(ok,name) values (false, msg || ' (tidak gagal)');
  exception when others then insert into _r(ok,name) values (true, msg); end;
end $$;
create or replace function pg_temp.login(u uuid, email text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub',u,'email',email,'role','authenticated')::text, false); end $$;

-- Pengguna
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','ahmad@a.my','{"full_name":"Ahmad Bendahari A"}'),
 ('00000000-0000-0000-0000-00000000000b','salleh@a.my','{"full_name":"Salleh Nazir A"}'),
 ('00000000-0000-0000-0000-00000000000c','zainal@b.my','{"full_name":"Zainal Admin B"}'),
 ('00000000-0000-0000-0000-00000000000d','ajk@a.my','{"full_name":"Kamarul AJK A"}'),
 ('00000000-0000-0000-0000-00000000000e','orangluar@x.my','{"full_name":"Orang Luar"}');

select pg_temp.ok((select count(*) from public.profiles)=5, 'Profil dicipta automatik untuk pengguna baharu');

set role authenticated;
-- Ahmad cipta Masjid A sebagai Bendahari
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select public.create_organization('Masjid Al-Hidayah','al-hidayah','masjid','Hulu Langat','treasurer') as org_a \gset
select pg_temp.ok((select count(*) from public.memberships where organization_id=:'org_a')=2, 'Pencipta mendapat peranan org_admin + Bendahari');
-- Zainal cipta Masjid B
select pg_temp.login('00000000-0000-0000-0000-00000000000c','zainal@b.my');
select public.create_organization('Surau An-Nur','an-nur','surau','Sepang','chairman') as org_b \gset
select set_config('t.org_a', :'org_a', false);

-- PENGASINGAN TENANT
select pg_temp.ok((select count(*) from public.organizations)=1, 'Admin B hanya nampak organisasinya sendiri');
select pg_temp.ok((select count(*) from public.organizations where id=:'org_a')=0, 'Admin B tidak boleh baca Masjid A walaupun dengan id');
update public.organizations set name='DIGODAM' where id=:'org_a';
select pg_temp.ok((select count(*) from public.memberships where organization_id=:'org_a')=0, 'Admin B tidak nampak ahli Masjid A');
select pg_temp.fails($$insert into public.memberships(organization_id,user_id,role) values ('$$||:'org_a'||$$','00000000-0000-0000-0000-00000000000c','org_admin')$$, 'Admin B tidak boleh menambah diri ke Masjid A');
select pg_temp.fails($$insert into public.invitations(organization_id,email,role,invited_by) values ('$$||:'org_a'||$$','zainal@b.my','org_admin','00000000-0000-0000-0000-00000000000c')$$, 'Admin B tidak boleh mencipta jemputan untuk Masjid A');
select pg_temp.ok((select count(*) from public.audit_logs where organization_id=:'org_a')=0, 'Admin B tidak boleh baca log audit Masjid A');
-- cuba pindah ahli sendiri ke org A dengan menukar organization_id
do $$ begin
  begin update public.memberships set organization_id=(select current_setting('t.org_a')::uuid) where role='chairman'; exception when others then null; end;
end $$;
reset role;
select pg_temp.ok((select count(*) from public.memberships where organization_id=:'org_a' and user_id='00000000-0000-0000-0000-00000000000c')=0, 'Menukar organization_id tidak boleh memintas pengasingan');
select pg_temp.fails($$update public.memberships set organization_id='$$||:'org_a'||$$' where organization_id='$$||:'org_b'||$$'$$, 'organization_id dikunci walaupun oleh pentadbir pangkalan data');
set role authenticated;

select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select pg_temp.ok((select name from public.organizations where id=:'org_a')='Masjid Al-Hidayah', 'Kemas kini daripada tenant lain tidak memberi kesan');

-- JEMPUTAN
insert into public.invitations(organization_id,email,role,invited_by) values (:'org_a','salleh@a.my','chairman','00000000-0000-0000-0000-00000000000a');
insert into public.invitations(organization_id,email,role,invited_by) values (:'org_a','ajk@a.my','committee','00000000-0000-0000-0000-00000000000a');
select token as tok_salleh from public.invitations where email='salleh@a.my' \gset
select token as tok_ajk from public.invitations where email='ajk@a.my' \gset
select pg_temp.login('00000000-0000-0000-0000-00000000000e','orangluar@x.my');
select pg_temp.fails($$select public.accept_invitation('$$||:'tok_salleh'||$$')$$, 'Jemputan tidak boleh digunakan oleh emel lain');
select pg_temp.login('00000000-0000-0000-0000-00000000000b','salleh@a.my');
select public.accept_invitation(:'tok_salleh');
select pg_temp.ok(app.has_role(:'org_a', array['chairman']::public.app_role[]), 'Nazir menyertai melalui jemputan');
select pg_temp.fails($$select public.accept_invitation('$$||:'tok_salleh'||$$')$$, 'Jemputan tidak boleh digunakan dua kali');
select pg_temp.login('00000000-0000-0000-0000-00000000000d','ajk@a.my');
select public.accept_invitation(:'tok_ajk');

-- PERANAN
-- AJK tidak boleh edit profil masjid
update public.organizations set name='Ditukar AJK' where id=:'org_a';
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select pg_temp.ok((select name from public.organizations where id=:'org_a')='Masjid Al-Hidayah', 'AJK tidak boleh mengubah profil masjid');
select pg_temp.login('00000000-0000-0000-0000-00000000000d','ajk@a.my');
select pg_temp.fails($$insert into public.memberships(organization_id,user_id,role) values ('$$||:'org_a'||$$','00000000-0000-0000-0000-00000000000d','org_admin')$$, 'AJK tidak boleh menaikkan peranan sendiri');
select pg_temp.ok((select count(*) from public.bank_accounts)=0 and (select count(*) from public.audit_logs)=0, 'AJK tidak boleh lihat akaun bank atau log audit');
select pg_temp.fails($$insert into public.bank_accounts(organization_id,bank_name,account_name,account_no) values ('$$||:'org_a'||$$','Bank Islam','Masjid','1209010045218')$$, 'AJK tidak boleh menambah akaun bank');
select pg_temp.ok((select count(*) from public.profiles)=3, 'AJK nampak nama rakan sekariah sahaja (3), bukan pengguna masjid lain');

-- Nazir edit profil
select pg_temp.login('00000000-0000-0000-0000-00000000000b','salleh@a.my');
update public.organizations set name='Masjid Al-Hidayah Kajang', district='Hulu Langat' where id=:'org_a';
select pg_temp.ok((select name from public.organizations where id=:'org_a')='Masjid Al-Hidayah Kajang', 'Nazir boleh menukar nama masjid');
select pg_temp.fails($$insert into public.memberships(organization_id,user_id,role) values ('$$||:'org_a'||$$','00000000-0000-0000-0000-00000000000e','treasurer')$$, 'Pengguna luar tidak boleh ditambah terus tanpa jemputan');
insert into public.memberships(organization_id,user_id,role) values (:'org_a','00000000-0000-0000-0000-00000000000d','secretary');
select pg_temp.ok((select count(*) from public.memberships where user_id='00000000-0000-0000-0000-00000000000d')=2, 'Nazir boleh menambah peranan Setiausaha kepada ahli sedia ada');
select pg_temp.fails($$insert into public.memberships(organization_id,user_id,role) values ('$$||:'org_a'||$$','00000000-0000-0000-0000-00000000000d','org_admin')$$, 'Nazir (bukan pentadbir) tidak boleh melantik pentadbir');

-- Bendahari tambah akaun bank; log audit menyorok nombor akaun
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
insert into public.bank_accounts(organization_id,bank_name,account_name,account_no,is_primary) values (:'org_a','Bank Islam','Masjid Al-Hidayah','12090100452188',true);
select pg_temp.ok((select new_data->>'account_no' from public.audit_logs where entity='bank_accounts' order by id desc limit 1)='****2188', 'Log audit menyorok nombor akaun bank');
select pg_temp.ok((select count(*) from public.audit_logs where entity='organizations' and action='UPDATE' and old_data->>'name'='Masjid Al-Hidayah')=1, 'Perubahan nama masjid direkod dengan nilai lama');
select pg_temp.ok((select actor_id from public.audit_logs where entity='organizations' and action='UPDATE' limit 1)='00000000-0000-0000-0000-00000000000b', 'Log audit merekod siapa membuat perubahan');
select pg_temp.fails($$update public.audit_logs set action='X'$$, 'Log audit tidak boleh diubah');
select pg_temp.fails($$delete from public.audit_logs$$, 'Log audit tidak boleh dipadam');
select pg_temp.fails($$insert into public.audit_logs(organization_id,action,entity) values ('$$||:'org_a'||$$','X','palsu')$$, 'Log audit tidak boleh ditulis terus');

-- Pentadbir terakhir tidak boleh dibuang
reset role;
select pg_temp.fails($$delete from public.memberships where organization_id='$$||:'org_a'||$$' and role='org_admin'$$, 'Pentadbir terakhir tidak boleh dibuang');
set role authenticated;

-- Pengguna tanpa log masuk
select set_config('request.jwt.claims','',false);
select pg_temp.ok((select count(*) from public.organizations)=0, 'Pengguna tanpa log masuk tidak nampak apa-apa');
select pg_temp.fails($$select public.create_organization('X','xxx','masjid','','treasurer')$$, 'Tanpa log masuk tidak boleh mencipta organisasi');
reset role;
set role anon;
select pg_temp.fails($$select count(*) from public.organizations$$, 'Peranan anon tiada akses ke jadual');
reset role;

-- LANGGANAN
select pg_temp.ok((select count(*) from public.subscriptions)=2, 'Setiap organisasi baharu mendapat langganan');
select pg_temp.ok((select app.subscription_state(:'org_a'))='percubaan', 'Organisasi baharu dalam tempoh percubaan');
select pg_temp.ok((select trial_ends_at::date from public.subscriptions where organization_id=:'org_a')=(now()+interval '30 days')::date, 'Percubaan 30 hari');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000d','ajk@a.my');
select pg_temp.ok((select count(*) from public.subscriptions)=1, 'AJK boleh melihat status langganan masjidnya');
select pg_temp.ok((select count(*) from public.subscription_invoices)=0, 'AJK tidak boleh melihat invois');
select pg_temp.fails($$select public.request_subscription_invoice('$$||:'org_a'||$$','bulanan')$$, 'AJK tidak boleh meminta invois');
select pg_temp.login('00000000-0000-0000-0000-00000000000c','zainal@b.my');
select pg_temp.fails($$select public.request_subscription_invoice('$$||:'org_a'||$$','bulanan')$$, 'Admin B tidak boleh meminta invois untuk Masjid A');
select pg_temp.ok((select count(*) from public.subscriptions where organization_id=:'org_a')=0, 'Admin B tidak nampak langganan Masjid A');
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select public.request_subscription_invoice(:'org_a','tahunan') as inv1 \gset
select pg_temp.ok((select amount_sen from public.subscription_invoices where id=:'inv1')=100000, 'Harga tahunan RM1,000 ditetapkan pelayan');
select pg_temp.ok((select public.request_subscription_invoice(:'org_a','tahunan'))=:'inv1', 'Invois menunggu yang sama digunakan semula');
select public.request_subscription_invoice(:'org_a','bulanan') as inv2 \gset
select pg_temp.ok((select amount_sen from public.subscription_invoices where id=:'inv2')=9000, 'Harga bulanan RM90');
select pg_temp.ok((select status from public.subscription_invoices where id=:'inv1')='dibatalkan', 'Invois lama dibatalkan apabila kitaran ditukar');
select pg_temp.fails($$update public.subscription_invoices set status='dibayar'$$, 'Bendahari tidak boleh menanda invois dibayar sendiri');
select pg_temp.fails($$update public.subscriptions set status='aktif', current_period_end=now()+interval '9 years'$$, 'Langganan tidak boleh diubah terus oleh pengguna');
select pg_temp.fails($$select public.mark_invoice_paid('$$||:'inv2'||$$','toyyibpay','X1')$$, 'Pengguna tidak boleh memanggil fungsi pengesahan bayaran');
reset role;
select public.mark_invoice_paid(:'inv2','toyyibpay','BILL-001');
select public.mark_invoice_paid(:'inv2','toyyibpay','BILL-001');
select pg_temp.ok((select app.subscription_state(:'org_a'))='aktif', 'Bayaran disahkan mengaktifkan langganan');
select pg_temp.ok((select current_period_end::date from public.subscriptions where organization_id=:'org_a')=(now()+interval '1 month')::date, 'Webhook berulang tidak melanjutkan tempoh dua kali');
select pg_temp.ok((select count(*) from public.audit_logs where entity='subscription_invoices')>=3, 'Perubahan invois direkod dalam log audit');
update public.subscriptions set trial_ends_at=now()-interval '1 day' where organization_id=:'org_b';
select pg_temp.ok((select app.subscription_state(:'org_b'))='tamat', 'Percubaan yang luput menjadi tamat');

-- PENTADBIR PLATFORM
insert into app.platform_admins(user_id) values ('00000000-0000-0000-0000-00000000000e');
select public.request_subscription_invoice(:'org_a','tahunan') as inv3 \gset
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select pg_temp.fails($$select * from public.admin_invoices()$$, 'Pentadbir masjid tidak boleh membuka panel platform');
select pg_temp.fails($$select public.admin_mark_invoice_paid('$$||:'inv3'||$$','X')$$, 'Pentadbir masjid tidak boleh menanda invois dibayar');
select pg_temp.ok(not public.am_i_platform_admin(), 'Pengguna biasa bukan pentadbir platform');
select pg_temp.login('00000000-0000-0000-0000-00000000000e','orangluar@x.my');
select pg_temp.ok(public.am_i_platform_admin(), 'Pentadbir platform dikenali');
select pg_temp.ok((select count(*) from public.admin_organizations())=2, 'Pentadbir platform nampak semua masjid');
select pg_temp.ok((select count(*) from public.admin_invoices() where status='menunggu')>=1, 'Pentadbir platform nampak invois menunggu');
select pg_temp.ok((select count(*) from public.organizations)=0, 'Pentadbir platform tidak dapat akses terus jadual masjid');
select pg_temp.fails($$select public.admin_mark_invoice_paid('$$||:'inv3'||$$','  ')$$, 'Rujukan bayaran wajib');
select public.admin_mark_invoice_paid(:'inv3','MBB-778899');
select pg_temp.ok((select status from public.admin_invoices() where id=:'inv3')='dibayar', 'Pentadbir platform menanda invois dibayar');
reset role;
select pg_temp.ok((select actor_id from public.audit_logs where entity='subscription_invoices' and entity_id=:'inv3' and action='UPDATE' order by created_at desc limit 1)='00000000-0000-0000-0000-00000000000e', 'Tindakan pentadbir platform direkod dalam log audit');

-- KEWANGAN: CARTA AKAUN, LEJAR, KUTIPAN
select pg_temp.ok((select count(*) from public.accounts where organization_id=:'org_a' and is_system)>=28, 'Carta akaun lalai dicipta untuk masjid baharu');
insert into public.bank_accounts (organization_id, bank_name, account_name, account_no, is_primary) values (:'org_a','Bank Islam','Masjid Al-Hidayah','12345678901234',false) returning id as bank_a \gset
select pg_temp.ok((select count(*) from public.accounts where bank_account_id=:'bank_a')=1, 'Akaun bank mendapat akaun lejar sendiri');
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000d','ajk@a.my');
select pg_temp.fails($$select public.record_collection('$$||:'org_a'||$$', current_date, 'jumaat', null, '{"50":2}', array['A','B','C'], null)$$, 'AJK tidak boleh merekod kutipan');
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select pg_temp.fails($$select public.record_collection('$$||:'org_a'||$$', current_date, 'jumaat', null, '{"50":2}', array['A','B'], null)$$, 'Kutipan perlu 3 pengira');
select pg_temp.fails($$select public.record_collection('$$||:'org_a'||$$', current_date, 'jumaat', null, '{"3":2}', array['A','B','C'], null)$$, 'Denominasi palsu ditolak');
select pg_temp.fails($$select public.record_collection('$$||:'org_a'||$$', current_date, 'jumaat', null, '{"50":-2}', array['A','B','C'], null)$$, 'Bilangan negatif ditolak');
select pg_temp.fails($$select public.record_collection('$$||:'org_a'||$$', current_date + 1, 'jumaat', null, '{"50":2}', array['A','B','C'], null)$$, 'Tarikh masa depan ditolak');
select public.record_collection(:'org_a', current_date, 'jumaat', 'Tabung utama', '{"100":12,"50":4,"10":7,"1":13,"0.50":3,"0.20":1}', array['Ali','Abu','Ahmad'], null) as col1 \gset
select pg_temp.ok((select total from public.collections where id=:'col1')=1484.70, 'Jumlah kutipan dikira di pelayan (RM1,484.70)');
select pg_temp.ok((select collection_no from public.collections where id=:'col1') like 'KT-%-0001', 'Nombor kutipan berturutan');
select pg_temp.ok((select balance from public.account_balances(:'org_a') where key='tunai')=1484.70, 'Tunai di tangan bertambah');
select pg_temp.ok((select balance from public.account_balances(:'org_a') where key='jumaat')=1484.70, 'Hasil Kutipan Jumaat direkod');
select pg_temp.ok((select sum(debit)=sum(credit) from public.journal_lines where organization_id=:'org_a'), 'Lejar seimbang');
select pg_temp.fails($$insert into public.journal_entries (organization_id, entry_no, entry_date, description, source) values ('$$||:'org_a'||$$','X',current_date,'Palsu','x')$$, 'Pengguna tidak boleh menulis terus ke jurnal');
select pg_temp.fails($$update public.collections set total = 1 where id = '$$||:'col1'||$$'$$, 'Kutipan tidak boleh diubah terus');
select pg_temp.fails($$delete from public.collections where id = '$$||:'col1'||$$'$$, 'Kutipan tidak boleh dipadam');
select pg_temp.fails($$select public.bank_collection('$$||:'col1'||$$', '$$||:'bank_a'||$$', current_date - 30, 'R1')$$, 'Tarikh bank-in sebelum kutipan ditolak');
select public.bank_collection(:'col1', :'bank_a', current_date, 'CDM 778899');
select pg_temp.ok((select status from public.collections where id=:'col1')='dibankkan', 'Kutipan ditanda dibankkan');
select pg_temp.ok((select balance from public.account_balances(:'org_a') where key='tunai')=0, 'Tunai berkurang selepas bank-in');
select pg_temp.ok((select balance from public.account_balances(:'org_a') a join public.accounts x on x.id=a.account_id where x.bank_account_id=:'bank_a')=1484.70, 'Baki bank bertambah');
select pg_temp.fails($$select public.bank_collection('$$||:'col1'||$$', '$$||:'bank_a'||$$', current_date, 'R2')$$, 'Tidak boleh bank-in dua kali');
select public.record_collection(:'org_a', current_date, 'khas', null, '{"10":5}', array['Ali','Abu','Ahmad'], 'Tabung pembangunan') as col2 \gset
select pg_temp.fails($$select public.cancel_collection('$$||:'col2'||$$', 'x')$$, 'Sebab pembatalan wajib');
select public.cancel_collection(:'col1', 'Tersilap rekod dua kali');
select pg_temp.ok((select status from public.collections where id=:'col1')='dibatalkan', 'Kutipan dibatalkan');
select pg_temp.ok((select balance from public.account_balances(:'org_a') where key='jumaat')=0, 'Pembalikan menolak hasil');
select pg_temp.ok((select balance from public.account_balances(:'org_a') a join public.accounts x on x.id=a.account_id where x.bank_account_id=:'bank_a')=0, 'Pembalikan menolak baki bank');
select pg_temp.ok((select count(*) from public.journal_entries where organization_id=:'org_a' and status='dibalikkan')=2, 'Catatan asal kekal, ditanda dibalikkan');
select pg_temp.ok((select balance from public.account_balances(:'org_a') where key='tunai')=50, 'Baki tunai betul selepas pembatalan (RM50 kutipan khas)');
select pg_temp.login('00000000-0000-0000-0000-00000000000d','ajk@a.my');
select pg_temp.ok((select count(*) from public.collections)=2, 'AJK boleh melihat kutipan masjidnya');
select pg_temp.ok((select count(*) from public.journal_lines)=0, 'AJK tidak boleh melihat lejar penuh');
select pg_temp.login('00000000-0000-0000-0000-00000000000c','zainal@b.my');
select pg_temp.ok((select count(*) from public.collections)=0, 'Masjid B tidak nampak kutipan Masjid A');
select pg_temp.ok((select count(*) from public.journal_lines)=0, 'Masjid B tidak nampak lejar Masjid A');
select pg_temp.fails($$select public.bank_collection('$$||:'col2'||$$', '$$||:'bank_a'||$$', current_date, 'X')$$, 'Masjid B tidak boleh bank-in kutipan Masjid A');
select pg_temp.fails($$select public.cancel_collection('$$||:'col2'||$$', 'Cubaan pencerobohan')$$, 'Masjid B tidak boleh membatalkan kutipan Masjid A');
reset role;
select pg_temp.fails($$select app.post_journal('$$||:'org_a'||$$', current_date, 'Tidak seimbang', 'ujian', null, jsonb_build_array(jsonb_build_object('account', app.account_id('$$||:'org_a'||$$','tunai'), 'debit', 10), jsonb_build_object('account', app.account_id('$$||:'org_a'||$$','jumaat'), 'credit', 9)))$$, 'Jurnal tidak seimbang ditolak');
select pg_temp.fails($$insert into public.journal_lines (entry_id, organization_id, account_id, debit) select id, organization_id, app.account_id(organization_id,'tunai'), 5 from public.journal_entries limit 1; set constraints all immediate$$, 'Baris tambahan yang menjadikan jurnal tidak seimbang ditolak');
select pg_temp.ok(app.post_journal(:'org_a', current_date, 'Seimbang', 'ujian', null, jsonb_build_array(jsonb_build_object('account', app.account_id(:'org_a','tunai'), 'debit', 10), jsonb_build_object('account', app.account_id(:'org_a','jumaat'), 'credit', 10))) is not null, 'Jurnal seimbang diterima');
select pg_temp.fails($$update public.journal_lines set debit = 1$$, 'Baris jurnal tidak boleh diubah walaupun oleh pentadbir pangkalan data');

-- LANGGANAN TAMAT: BACA SAHAJA
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c','zainal@b.my');
select pg_temp.ok((select app.subscription_state(:'org_b'))='tamat', 'Masjid B dalam keadaan tamat');
select pg_temp.fails($$select public.record_collection('$$||:'org_b'||$$', current_date, 'jumaat', null, '{"50":2}', array['A','B','C'], null)$$, 'Masjid tamat langganan tidak boleh merekod kutipan baharu');
select pg_temp.ok((select count(*) from public.accounts where organization_id=:'org_b')>0, 'Masjid tamat langganan masih boleh membaca data');
reset role;
update public.subscriptions set trial_ends_at = now() + interval '5 days' where organization_id = :'org_b';
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000c','zainal@b.my');
select pg_temp.ok(public.record_collection(:'org_b', current_date, 'jumaat', null, '{"50":2}', array['A','B','C'], null) is not null, 'Selepas disambung, masjid boleh merekod semula');
reset role;

-- RESIT RASMI (BR-KMS 005)
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000d','ajk@a.my');
select pg_temp.fails($$select public.issue_receipt('$$||:'org_a'||$$', current_date, 'Haji Ali', null, 'harian', 'Derma', 100, 'tunai', null, null)$$, 'AJK tidak boleh mengeluarkan resit');
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select pg_temp.fails($$select public.issue_receipt('$$||:'org_a'||$$', current_date, 'Haji Ali', null, 'jumaat', 'Derma', 100, 'tunai', null, null)$$, 'Kategori kutipan Jumaat tidak dibenarkan pada resit');
select pg_temp.fails($$select public.issue_receipt('$$||:'org_a'||$$', current_date, 'Haji Ali', null, 'harian', 'Derma', 100.555, 'tunai', null, null)$$, 'Amaun lebih 2 tempat perpuluhan ditolak');
select pg_temp.fails($$select public.issue_receipt('$$||:'org_a'||$$', current_date, 'Haji Ali', null, 'harian', 'Derma', 100, 'pindahan', 'X1', null)$$, 'Bukan tunai perlu akaun bank');
select pg_temp.fails($$select public.issue_receipt('$$||:'org_a'||$$', current_date, 'Haji Ali', null, 'harian', 'Derma', 100, 'cek', null, '$$||:'bank_a'||$$')$$, 'Cek perlu nombor cek');
select public.issue_receipt(:'org_a', current_date, 'Haji Ali bin Abu', '0123456789', 'harian', 'Derma pembangunan surau', 250.50, 'tunai', null, null) as rs1 \gset
select public.issue_receipt(:'org_a', current_date, 'Syarikat ABC Sdn Bhd', null, 'korporat', 'Sumbangan korporat', 5000, 'pindahan', 'IBG 9988', :'bank_a') as rs2 \gset
select pg_temp.ok((select receipt_no from public.receipts where id=:'rs1')='A00001' and (select receipt_no from public.receipts where id=:'rs2')='A00002', 'Nombor resit berturutan dengan awalan masjid');
select pg_temp.ok((select status from public.receipts where id=:'rs2')='dibankkan', 'Terimaan pindahan terus ke bank');
select pg_temp.ok((select balance from public.account_balances(:'org_a') where key='korporat')=5000, 'Hasil sumbangan korporat direkod');
select public.bank_receipt(:'rs1', :'bank_a', current_date, 'CDM 1');
select pg_temp.ok((select status from public.receipts where id=:'rs1')='dibankkan', 'Resit tunai dibankkan');
select pg_temp.fails($$select public.bank_receipt('$$||:'rs2'||$$', '$$||:'bank_a'||$$', current_date, 'X')$$, 'Resit pindahan tidak boleh dibankkan semula');
select public.cancel_receipt(:'rs2', 'Pembayar tersilap pindah');
select pg_temp.ok((select balance from public.account_balances(:'org_a') where key='korporat')=0, 'Pembatalan resit membalikkan hasil');
select pg_temp.ok((select sum(debit)=sum(credit) from public.journal_lines where organization_id=:'org_a'), 'Lejar kekal seimbang selepas resit');
select pg_temp.fails($$delete from public.receipts$$, 'Resit tidak boleh dipadam');
select pg_temp.login('00000000-0000-0000-0000-00000000000d','ajk@a.my');
select pg_temp.ok((select count(*) from public.receipts)=0, 'AJK tidak nampak nama pembayar pada resit');
select pg_temp.login('00000000-0000-0000-0000-00000000000c','zainal@b.my');
select pg_temp.ok((select count(*) from public.receipts)=0, 'Masjid B tidak nampak resit Masjid A');
select pg_temp.fails($$select public.cancel_receipt('$$||:'rs1'||$$', 'Cubaan pencerobohan')$$, 'Masjid B tidak boleh membatalkan resit Masjid A');
reset role;

-- BAUCAR BAYARAN (BR-KMS 007)
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000b','salleh@a.my');
select pg_temp.fails($$select public.create_voucher('$$||:'org_a'||$$', current_date, 'TNB', null, 'utiliti', 'Bil elektrik', 800, null, 'pindahan', '$$||:'bank_a'||$$', null, null)$$, 'Nazir tidak menyediakan baucar (Bendahari sahaja)');
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select pg_temp.fails($$select public.create_voucher('$$||:'org_a'||$$', current_date, 'TNB', null, 'jumaat', 'Bil', 800, null, 'pindahan', '$$||:'bank_a'||$$', null, null)$$, 'Kategori hasil tidak boleh digunakan pada baucar');
select pg_temp.fails($$select public.create_voucher('$$||:'org_a'||$$', current_date, 'Kontraktor X', null, 'selenggara', 'Bumbung', 60000, null, 'cek', '$$||:'bank_a'||$$', null, null)$$, 'Melebihi RM50,000 perlu rujukan minit mesyuarat');
select pg_temp.fails($$select public.create_voucher('$$||:'org_a'||$$', current_date, 'Kontraktor Y', null, 'selenggara', 'Bina dewan', 600000, null, 'cek', '$$||:'bank_a'||$$', 'MJK 3/2026', null)$$, 'Melebihi RM500,000 perlu rujukan JATUMS');
select public.create_voucher(:'org_a', current_date, 'Tenaga Nasional Berhad', null, 'utiliti', 'Bil elektrik November', 800, 'TNB-11-2026', 'pindahan', :'bank_a', null, null) as pv1 \gset
select pg_temp.ok((select tier from public.payment_vouchers where id=:'pv1')=1 and (select voucher_no from public.payment_vouchers where id=:'pv1') like 'PV-%-0001', 'Baucar tahap 1 dengan nombor berturutan');
select pg_temp.fails($$select public.approve_voucher('$$||:'pv1'||$$', null)$$, 'Penyedia tidak boleh meluluskan baucar sendiri');
select pg_temp.fails($$select public.pay_voucher('$$||:'pv1'||$$', current_date, 'IBG1')$$, 'Baucar belum lulus tidak boleh dibayar');
select pg_temp.login('00000000-0000-0000-0000-00000000000d','ajk@a.my');
select pg_temp.fails($$select public.approve_voucher('$$||:'pv1'||$$', null)$$, 'AJK tidak boleh meluluskan baucar');
select pg_temp.ok((select count(*) from public.payment_vouchers)=0, 'AJK tidak nampak baucar');
select pg_temp.login('00000000-0000-0000-0000-00000000000c','zainal@b.my');
select pg_temp.fails($$select public.approve_voucher('$$||:'pv1'||$$', null)$$, 'Masjid B tidak boleh meluluskan baucar Masjid A');
select pg_temp.login('00000000-0000-0000-0000-00000000000b','salleh@a.my');
select pg_temp.ok(public.approve_voucher(:'pv1', 'Disemak')='diluluskan', 'Pegawai Pengawal meluluskan baucar tahap 1');
select pg_temp.fails($$select public.approve_voucher('$$||:'pv1'||$$', null)$$, 'Tidak boleh lulus dua kali');
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select pg_temp.fails($$select public.pay_voucher('$$||:'pv1'||$$', current_date - 5, 'IBG1')$$, 'Tarikh bayaran sebelum tarikh baucar ditolak');
select public.pay_voucher(:'pv1', current_date, 'IBG 445566');
select pg_temp.ok((select status from public.payment_vouchers where id=:'pv1')='dibayar', 'Baucar dibayar');
select pg_temp.ok((select balance from public.account_balances(:'org_a') where key='utiliti')=800, 'Belanja utiliti direkod');
select pg_temp.ok((select balance from public.account_balances(:'org_a') a join public.accounts x on x.id=a.account_id where x.bank_account_id=:'bank_a')=250.50-800, 'Baki bank berkurang');
select public.create_voucher(:'org_a', current_date, 'Kedai Besi Sdn Bhd', null, 'selenggara', 'Baiki pagar', 12000, 'INV-9', 'cek', :'bank_a', null, null) as pv2 \gset
select public.create_voucher(:'org_a', current_date, 'Kontraktor Z', null, 'selenggara', 'Naik taraf tandas', 80000, null, 'cek', :'bank_a', 'Minit MJK 4/2026 perkara 3', null) as pv3 \gset
select pg_temp.ok((select tier from public.payment_vouchers where id=:'pv2')=2 and (select tier from public.payment_vouchers where id=:'pv3')=3, 'Tahap had kuasa dikira di pelayan');
select pg_temp.login('00000000-0000-0000-0000-00000000000b','salleh@a.my');
select pg_temp.ok(public.approve_voucher(:'pv2', null)='diluluskan', 'Tahap 2: Pegawai Pengawal + Bendahari (penyedia) lengkap');
select public.reject_voucher(:'pv3', 'Tunggu sebut harga ketiga');
select pg_temp.ok((select status from public.payment_vouchers where id=:'pv3')='ditolak', 'Baucar boleh ditolak dengan sebab');
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select pg_temp.fails($$select public.pay_voucher('$$||:'pv3'||$$', current_date, 'C1')$$, 'Baucar ditolak tidak boleh dibayar');
select pg_temp.fails($$select public.pay_voucher('$$||:'pv2'||$$', current_date, null)$$, 'Bayaran cek perlu nombor cek');
select public.pay_voucher(:'pv2', current_date, '000123');
select public.cancel_voucher(:'pv2', 'Cek tidak ditunaikan, dibatalkan');
select pg_temp.ok((select balance from public.account_balances(:'org_a') where key='selenggara')=0, 'Pembatalan baucar membalikkan belanja');
select pg_temp.ok((select sum(debit)=sum(credit) from public.journal_lines where organization_id=:'org_a'), 'Lejar kekal seimbang selepas baucar');
select pg_temp.fails($$update public.payment_vouchers set amount = 1 where id = '$$||:'pv1'||$$'$$, 'Baucar tidak boleh diubah terus');
select pg_temp.fails($$delete from public.voucher_approvals$$, 'Rekod kelulusan tidak boleh dipadam');
reset role;
select pg_temp.fails($$update public.voucher_approvals set capacity = 'bendahari'$$, 'Rekod kelulusan tidak boleh diubah walaupun oleh pentadbir pangkalan data');

-- BAKI AWAL, BUKU TUNAI, LAPORAN, IMPORT, PENYATA BANK
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000a','ahmad@a.my');
select pg_temp.fails($$select public.set_opening_balance('$$||:'org_a'||$$', current_date + 1, 100, '[]', 0)$$, 'Baki awal bertarikh masa depan ditolak');
select pg_temp.fails($$select public.set_opening_balance('$$||:'org_a'||$$', current_date - 1, 100, '[]', 200)$$, 'Bahagian amanah melebihi jumlah ditolak');
select pg_temp.ok(public.set_opening_balance(:'org_a', current_date - 60, 500, jsonb_build_array(jsonb_build_object('bank_account_id', :'bank_a', 'amount', 20000)), 5000) is not null, 'Baki awal dimasukkan (tunai RM500, bank RM20,000, amanah RM5,000)');
select pg_temp.fails($$select public.set_opening_balance('$$||:'org_a'||$$', current_date - 90, 1, '[]', 0)$$, 'Baki awal hanya sekali');
select pg_temp.ok((select balance from public.account_balances(:'org_a') where key='dana_amanah')=5000 and (select balance from public.account_balances(:'org_a') where key='dana_am')=15500, 'Baki awal dikreditkan ke dana am dan amanah');
select pg_temp.ok((select count(*) from public.cash_book(:'org_a', current_date - 60, current_date) where source='baki_awal')=1, 'Buku Tunai memaparkan baki awal');
select pg_temp.ok((select sum(cash_delta)+sum(bank_delta) from public.cash_book(:'org_a', current_date - 365, current_date))=(select sum(balance) from public.account_balances(:'org_a') where key='tunai' or key like 'bank_%'), 'Pergerakan Buku Tunai sama dengan baki lejar');
select pg_temp.ok((select coalesce(sum(amount),0) from public.report_totals(:'org_a', current_date - 365, current_date) where side='P' and br002='pentadbiran')=800, 'Laporan: perbelanjaan pentadbiran (utiliti RM800)');
select pg_temp.ok((select coalesce(sum(amount),0) from public.report_totals(:'org_a', current_date - 365, current_date) where side='T' and br019='am')=260.50, 'Laporan: pembatalan tidak dikira sebagai terimaan (RM250.50 resit + RM10 jurnal ujian)');
select pg_temp.fails($$select public.import_transactions('$$||:'org_a'||$$', '[{"date":"2000-01-01","desc":"Lama","category":"jumaat","direction":"masuk","amount":10}]')$$, 'Import sebelum tarikh baki awal ditolak');
select pg_temp.fails($$select public.import_transactions('$$||:'org_a'||$$', '[{"date":"2026-11-20","desc":"Salah","category":"utiliti","direction":"masuk","amount":10}]')$$, 'Import kategori salah arah ditolak');
select pg_temp.ok(public.import_transactions(:'org_a', jsonb_build_array(
  jsonb_build_object('date', current_date - 30, 'ref', 'KT lama', 'desc', 'Kutipan Jumaat', 'category', 'jumaat', 'direction', 'masuk', 'amount', 1200.40, 'account', 'tunai'),
  jsonb_build_object('date', current_date - 29, 'ref', 'PV lama', 'desc', 'Bil air', 'category', 'utiliti', 'direction', 'keluar', 'amount', 85.20, 'account', :'bank_a'))) = 2, 'Import 2 rekod lama');
select pg_temp.ok((select sum(debit)=sum(credit) from public.journal_lines where organization_id=:'org_a'), 'Lejar seimbang selepas import');
select public.import_bank_statement(:'org_a', :'bank_a', current_date, 20000, 99999.99, 'penyata.csv', jsonb_build_array(
  jsonb_build_object('date', current_date - 29, 'desc', 'JomPAY AIR SELANGOR', 'out', 85.20),
  jsonb_build_object('date', current_date, 'desc', 'CAJ PERKHIDMATAN', 'out', 2.00, 'suggested', 'pejabat'))) as st1 \gset
select pg_temp.ok((select count(*) from public.bank_statement_lines where statement_id=:'st1' and matched_line_id is not null)=1, 'Penyata bank dipadankan secara automatik');
select pg_temp.fails($$select public.import_bank_statement('$$||:'org_a'||$$', '$$||:'bank_a'||$$', current_date, 0, 1, 'x', '[]')$$, 'Penyata tempoh sama tidak boleh dimuat naik dua kali');
select pg_temp.login('00000000-0000-0000-0000-00000000000d','ajk@a.my');
select pg_temp.ok((select count(*) from public.bank_statement_lines)=0, 'AJK tidak nampak penyata bank');
select pg_temp.ok((select count(*) from public.cash_book(:'org_a', current_date - 365, current_date))=0, 'AJK tidak nampak Buku Tunai penuh');
select pg_temp.fails($$select public.import_transactions('$$||:'org_a'||$$', '[{"date":"2026-11-20","desc":"x","category":"jumaat","direction":"masuk","amount":1}]')$$, 'AJK tidak boleh mengimport');
select pg_temp.login('00000000-0000-0000-0000-00000000000c','zainal@b.my');
select pg_temp.fails($$select public.delete_bank_statement('$$||:'st1'||$$')$$, 'Masjid B tidak boleh memadam penyata Masjid A');
select pg_temp.ok((select count(*) from public.report_totals(:'org_a', current_date - 365, current_date))=0, 'Masjid B tidak nampak laporan Masjid A');
reset role;

-- LAPOR MASALAH DAN LOG RALAT
set role authenticated;
select pg_temp.login('00000000-0000-0000-0000-00000000000d','ajk@a.my');
select pg_temp.ok(public.report_issue(:'org_a', '/o/al-hidayah/kewangan', 'Butang simpan tidak berfungsi', 'test') is not null, 'Pengguna boleh melapor masalah');
select pg_temp.ok((select count(*) from public.support_tickets)=1, 'Pengguna melihat laporan sendiri');
select pg_temp.fails($$select * from public.admin_tickets()$$, 'Pengguna biasa tidak boleh membaca semua laporan');
select public.log_client_error('/x', 'TypeError: undefined', 'abc', null, 'test');
select pg_temp.login('00000000-0000-0000-0000-00000000000c','zainal@b.my');
select pg_temp.ok((select count(*) from public.support_tickets)=0, 'Pengguna lain tidak nampak laporan orang lain');
select pg_temp.login('00000000-0000-0000-0000-00000000000e','orangluar@x.my');
select pg_temp.ok((select count(*) from public.admin_tickets())=1 and (select count(*) from public.admin_errors())=1, 'Pentadbir platform melihat laporan dan ralat');
reset role;
set role anon;
select pg_temp.ok(public.health_check()='ok', 'Pemeriksaan kesihatan boleh dipanggil tanpa log masuk');
reset role;

-- Keputusan
\o
select n, case when ok then 'LULUS' else 'GAGAL' end as keputusan, name from _r order by n;
do $$ declare f int; t int; begin
  select count(*) filter (where not ok), count(*) into f, t from _r;
  raise notice '% / % ujian lulus', t-f, t;
  if f > 0 then raise exception '% ujian gagal', f; end if;
end $$;
