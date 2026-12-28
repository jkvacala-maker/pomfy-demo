-- Prístupy: nové vinárstvo, pozvánky, pridanie k vinárstvu (kód / pozvánka / blokovanie), profil, zmazanie účtu.
begin;
select plan(30);

do $$
begin
  perform tests.create_user(e) from unnest(array['pa@t', 'o1@t', 'st2@t', 'c1@t', 'c2@t', 'fm@t', 'fm2@t', 'zly@t']) e;
  insert into platform_admins values (tests.u('pa@t'));
end $$;

-- Platform admin založí vinárstvo, owner prijme pozvánku
select tests.as_user(tests.u('o1@t'));
select throws_ok($$select create_winery('nova-w', 'Nová W', 'NW', 'NW', 'o1@t')$$, '42501', null, 'vinárstvo zakladá len platform admin');
select tests.as_user(tests.u('pa@t'));
create temporary table tok (k text primary key, v text) on commit drop;
grant all on tok to authenticated;
insert into tok select 'owner', create_winery('nova-w', 'Nová W', 'NW', 'NW', 'o1@t');
select is((select visibility::text from wineries where slug = 'nova-w'), 'invite', 'nové vinárstvo je na pozvánku');
select tests.as_user(tests.u('zly@t'));
select throws_ok($$select accept_invitation((select v from tok where k = 'owner'))$$, '42501', null, 'pozvánku nepoužije iný e-mail');
select tests.as_user(tests.u('o1@t'));
select lives_ok($$select accept_invitation((select v from tok where k = 'owner'))$$, 'owner prijme pozvánku');
select is((select role::text from winery_members where winery_id = tests.w('nova-w') and user_id = tests.u('o1@t')), 'owner', 'o1 je owner');
select throws_ok($$select accept_invitation((select v from tok where k = 'owner'))$$, '22023', null, 'pozvánka sa nedá použiť dvakrát');
select throws_ok('select * from invitations', '42501', null, 'pozvánky klient priamo nečíta');

-- Owner pozve Winery Staff
insert into tok select 'staff', create_invitation('winery_admin', 'st2@t', tests.w('nova-w'), null, 'staff');
select tests.as_user(tests.u('c1@t'));
select throws_ok($$select create_invitation('winery_admin', 'c2@t', tests.w('nova-w'), null, 'staff')$$, '42501', null, 'cudzí nepozýva do vinárstva');
select tests.as_user(tests.u('st2@t'));
select lives_ok($$select accept_invitation((select v from tok where k = 'staff'))$$, 'staff prijme pozvánku');
select ok(is_winery_admin(tests.w('nova-w')), 'st2 je Winery Staff');
select throws_ok($$select create_invitation('winery_admin', 'c2@t', tests.w('nova-w'), null, 'staff')$$, '42501', null, 'staff (nie owner) nepozýva ďalší staff');

-- Expirovaná pozvánka
select tests.as_user(tests.u('o1@t'));
insert into tok select 'old', create_invitation('customer', 'c2@t', tests.w('nova-w'), null, '');
select tests.as_owner();
update invitations set expires_at = now() - interval '1 day' where email = 'c2@t';
select tests.as_user(tests.u('c2@t'));
select throws_ok($$select accept_invitation((select v from tok where k = 'old'))$$, '22023', null, 'expirovaná pozvánka');
select throws_ok($$select join_winery('nova-w')$$, '42501', null, 'do vinárstva na pozvánku sa nedá pridať samo');

-- Vinárstvo na kód
select tests.as_user(tests.u('o1@t'));
update wineries set visibility = 'code', join_code = 'VINO24' where id = tests.w('nova-w');
select is(winery_join_code(tests.w('nova-w')), 'VINO24', 'staff vidí kód vinárstva');
select tests.as_user(tests.u('c1@t'));
select throws_ok($$select winery_join_code(tests.w('nova-w'))$$, '42501', null, 'zákazník kód nevidí');
select throws_ok($$select join_winery('nova-w', 'zly')$$, '22023', null, 'nesprávny kód');
select is((select (join_winery('nova-w', 'vino24')).status::text), 'approved', 'osoba so správnym kódom je schválená hneď');
select is((select (join_winery('nova-w', 'VINO24')).status::text), 'approved', 'druhé pridanie vráti ten istý vzťah');
select is((select count(*)::int from customer_links where user_id = tests.u('c1@t')), 1, 'vzťah je len jeden');

-- Firma s kódom čaká na schválenie
select tests.as_user(tests.u('fm@t'));
insert into organizations (name, ico) values ('FM Vinotéka', '44444444');
select is((select (join_winery('nova-w', 'VINO24', tests.o('44444444'))).status::text), 'pending', 'firma s kódom čaká na schválenie');
select tests.as_user(tests.u('c1@t'));
select throws_ok($$select join_winery('nova-w', 'VINO24', tests.o('44444444'))$$, '42501', null, 'nečlen nepridá cudziu firmu');

-- Pozvánka pre zákazníka
select tests.as_user(tests.u('o1@t'));
insert into tok select 'cust', create_invitation('customer', 'c2@t', tests.w('nova-w'), null, '');
select tests.as_user(tests.u('c2@t'));
select lives_ok($$select accept_invitation((select v from tok where k = 'cust'))$$, 'zákazník prijme pozvánku');
select is((select status::text from customer_links where user_id = tests.u('c2@t')), 'approved', 'pozvaný zákazník je schválený');

-- Blokovanie
select tests.as_user(tests.u('o1@t'));
update customer_links set status = 'blocked' where user_id = tests.u('c2@t');
select tests.as_user(tests.u('c2@t'));
select throws_ok($$select join_winery('nova-w', 'VINO24')$$, '42501', null, 'zablokovaný sa znova nepridá');

-- Profil
select tests.as_user(tests.u('c1@t'));
select lives_ok($$insert into profiles (user_id, name, phone) values (auth.uid(), 'Cyril', '0900')$$, 'vlastný profil');
select tests.as_user(tests.u('c2@t'));
select is((select count(*)::int from profiles), 0, 'cudzí profil nevidno');

-- Zmazanie účtu
select tests.as_user(tests.u('o1@t'));
select throws_ok($$select delete_account()$$, 'P0001', null, 'jediný owner sa nezmaže');
insert into wines (winery_id, slug, name, category, price) values (tests.w('nova-w'), 'nw-1', 'NW 1', 'biele', 900);
insert into pickup_hours (winery_id, weekday, opens, closes) select tests.w('nova-w'), d, '09:00', '17:00' from generate_series(0, 6) d;
select tests.as_user(tests.u('c1@t'));
insert into tok select 'c1order', (place_order(tests.w('nova-w'), jsonb_build_object(tests.wine('nw-1')::text, 1), jsonb_build_object('type', 'pickup', 'date', tests.today()::text))).number;
select lives_ok($$select delete_account()$$, 'zákazník zmaže účet');
select tests.as_owner();
select is((select count(*)::int from auth.users where email = 'c1@t'), 0, 'používateľ je preč');
select is((select customer - 'type' from orders where number = (select v from tok where k = 'c1order')), '{"anonymized": true}'::jsonb, 'objednávka ostane bez osobných údajov');

-- Firma: odchod ownera povýši ďalšieho člena
insert into org_members values (tests.o('44444444'), tests.u('fm2@t'), 'member');
select tests.as_user(tests.u('fm@t'));
select lives_ok($$select delete_account()$$, 'owner firmy zmaže účet');
select tests.as_owner();
select is((select role::text from org_members where org_id = tests.o('44444444') and user_id = tests.u('fm2@t')), 'owner', 'ďalší člen je nový owner firmy');

select * from finish();
rollback;
