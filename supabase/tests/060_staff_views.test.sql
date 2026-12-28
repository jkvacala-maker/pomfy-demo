-- Prehľady pre Winery Staff: odberatelia (s menom, e-mailom, obratom) a tím. Zákazník ich nevidí.
begin;
select plan(9);

do $$
begin
  perform tests.create_user(e) from unnest(array['sv-o@t', 'sv-s@t', 'sv-p@t', 'sv-f@t', 'sv-x@t']) e;
  insert into wineries (slug, name, short_name, order_prefix, visibility) values ('w-sv', 'SV', 'SV', 'SV', 'public');
  insert into winery_members values (tests.w('w-sv'), tests.u('sv-o@t'), 'owner'), (tests.w('w-sv'), tests.u('sv-s@t'), 'staff');
  insert into profiles (user_id, name) values (tests.u('sv-p@t'), 'Petra Malá');
  insert into organizations (name, ico) values ('SV Bistro', '70000000');
  insert into org_members values (tests.o('70000000'), tests.u('sv-f@t'), 'owner');
  insert into customer_links (winery_id, user_id, status) values (tests.w('w-sv'), tests.u('sv-p@t'), 'approved');
  insert into customer_links (winery_id, org_id, status, discount_rate) values (tests.w('w-sv'), tests.o('70000000'), 'pending', 0.15);
  insert into orders (winery_id, number, placed_by, fulfilment_type, totals, created_at) values
    (tests.w('w-sv'), 'SV-1', tests.u('sv-p@t'), 'pickup', '{"gross": 2000, "bottles": 2}', now() - interval '2 days'),
    (tests.w('w-sv'), 'SV-2', tests.u('sv-p@t'), 'pickup', '{"gross": 3000, "bottles": 3}', now()),
    (tests.w('w-sv'), 'SV-3', tests.u('sv-p@t'), 'pickup', '{"gross": 9999, "bottles": 9}', now());
  update orders set status = 'cancelled' where number = 'SV-3';
end $$;

select tests.as_user(tests.u('sv-s@t'));
select is((select count(*)::int from winery_customers(tests.w('w-sv'))), 2, 'staff vidí oboch odberateľov');
select is((select row(name, email, orders, gross)::text from winery_customers(tests.w('w-sv')) where kind = 'person'),
  '("Petra Malá",sv-p@t,2,5000)', 'osoba: meno, e-mail, obrat bez zrušených');
select is((select row(name, ico, status::text, discount_rate)::text from winery_customers(tests.w('w-sv')) where kind = 'company'),
  '("SV Bistro",70000000,pending,0.15)', 'firma: názov, IČO, stav, zľava');
select is((select string_agg(email || ':' || role::text, ',' order by email) from winery_team(tests.w('w-sv'))), 'sv-o@t:owner,sv-s@t:staff', 'tím vinárstva');
select ok((select is_me from winery_team(tests.w('w-sv')) where email = 'sv-s@t'), 'označí aktuálneho používateľa');
select tests.as_user(tests.u('sv-p@t'));
select throws_ok($$select * from winery_customers(tests.w('w-sv'))$$, '42501', null, 'zákazník nevidí zoznam odberateľov');
select throws_ok($$select * from winery_team(tests.w('w-sv'))$$, '42501', null, 'zákazník nevidí tím');
select tests.as_user(tests.u('sv-x@t'));
select is((select count(*)::int from my_access()), 0, 'cudzí nemá žiadne vinárstvo');
select tests.as_user(tests.u('sv-o@t'));
select is((select row(slug, role)::text from my_access()), '(w-sv,owner)', 'moje vinárstva ako Winery Staff');

select * from finish();
rollback;
