-- Kto čo vidí a smie meniť. A = public, B = code, C = invite.
-- a1: owner A + staff B; c1: owner C; f1/f2: firmy F1/F2 schválené v A; p1: osoba schválená v C; x: cudzí.
begin;
select plan(33);

do $$
begin
  perform tests.create_user(e) from unnest(array['a1@t', 'c1@t', 'f1@t', 'f2@t', 'p1@t', 'x@t']) e;
  insert into wineries (slug, name, short_name, order_prefix, visibility, join_code)
  values ('w-a', 'A', 'A', 'WA', 'public', null), ('w-b', 'B', 'B', 'WB', 'code', 'KOD123'), ('w-c', 'C', 'C', 'WC', 'invite', null);
  insert into winery_members (winery_id, user_id, role) values
    (tests.w('w-a'), tests.u('a1@t'), 'owner'), (tests.w('w-b'), tests.u('a1@t'), 'staff'), (tests.w('w-c'), tests.u('c1@t'), 'owner');
  insert into organizations (name, ico) values ('F1', '11111111'), ('F2', '22222222');
  insert into org_members (org_id, user_id, role) values (tests.o('11111111'), tests.u('f1@t'), 'owner'), (tests.o('22222222'), tests.u('f2@t'), 'owner');
  insert into customer_links (winery_id, org_id, status) values (tests.w('w-a'), tests.o('11111111'), 'approved'), (tests.w('w-a'), tests.o('22222222'), 'approved');
  insert into customer_links (winery_id, user_id, status) values (tests.w('w-c'), tests.u('p1@t'), 'approved');
  insert into wines (winery_id, slug, name, category, price, stock) values
    (tests.w('w-a'), 'vino-a', 'A', 'biele', 1000, 10), (tests.w('w-b'), 'vino-b', 'B', 'biele', 1000, null), (tests.w('w-c'), 'vino-c', 'C', 'biele', 1000, null);
  insert into orders (winery_id, number, placed_by, org_id, fulfilment_type) values
    (tests.w('w-a'), 'A-1', tests.u('f1@t'), tests.o('11111111'), 'delivery'),
    (tests.w('w-a'), 'A-2', tests.u('f2@t'), tests.o('22222222'), 'delivery'),
    (tests.w('w-c'), 'C-1', tests.u('p1@t'), null, 'pickup');
end $$;

-- Anonym
select tests.as_anon();
select is((select count(*)::int from wines where slug = 'vino-a'), 1, 'anonym vidí katalóg verejného vinárstva');
select is((select count(*)::int from wines where slug in ('vino-b', 'vino-c')), 0, 'anonym nevidí katalóg code/invite vinárstva');
select throws_ok('select join_code from wineries', '42501', null, 'anonym nevidí join_code');
select throws_ok('select stock from wines', '42501', null, 'anonym nevidí stav skladu');
select is((select count(*)::int from wineries where slug like 'w-%'), 1, 'anonym vidí len verejné vinárstvo');

-- Winery Staff a1 (A owner, B staff)
select tests.as_user(tests.u('a1@t'));
select results_eq('select number from orders order by number', $$values ('A-1'), ('A-2')$$, 'a1 vidí objednávky A, nie C');
select is((select count(*)::int from wineries where slug like 'w-%'), 2, 'a1 vidí A a B, nie C');
select lives_ok($$update customer_links set discount_rate = 0.25 where org_id = tests.o('11111111')$$, 'a1 nastaví zľavu firme');
select is((select discount_rate from customer_links where org_id = tests.o('11111111')), 0.25::numeric, 'zľava F1 je 25 %');
select lives_ok($$update wines set price = 1 where slug = 'vino-c'$$, 'update cudzieho vína prejde bez chyby, ale nič nezmení');
select is(record_stock(tests.wine('vino-a'), 'receipt', 24, 'nová várka'), 34, 'príjem 24 k 10 = 34');
select is(record_stock(tests.wine('vino-a'), 'count', 20, 'inventúra'), 20, 'inventúra nastaví 20');
select is((select delta from stock_moves where kind = 'count'), -14, 'inventúra zapíše rozdiel -14');
select throws_ok($$select record_stock(tests.wine('vino-a'), 'adjust', -25, '')$$, '22003', null, 'sklad nejde do mínusu');
select throws_ok($$select record_stock(tests.wine('vino-c'), 'receipt', 5, '')$$, '42501', null, 'a1 nezapíše sklad cudzieho vinárstva');
select throws_ok($$select record_stock(tests.wine('vino-a'), 'order', 1, '')$$, '22023', null, 'pohyb order nejde zapísať ručne');
select is((select stock from stock_overview(tests.w('w-a')) where slug = 'vino-a'), 20, 'staff vidí stav skladu');

-- Firma f1
select tests.as_user(tests.u('f1@t'));
select results_eq('select number from orders', $$values ('A-1')$$, 'f1 vidí len objednávku svojej firmy');
select throws_ok($$insert into orders (winery_id, number, fulfilment_type) values (tests.w('w-a'), 'X-1', 'pickup')$$, '42501', null, 'klient nevkladá objednávky priamo');
select throws_ok($$select * from stock_overview(tests.w('w-a'))$$, '42501', null, 'firma nevidí sklad');
select is((select count(*)::int from stock_moves), 0, 'firma nevidí pohyby skladu');

-- Osoba p1 (schválená v invite vinárstve C)
select tests.as_user(tests.u('p1@t'));
select results_eq('select number from orders', $$values ('C-1')$$, 'p1 vidí len svoju objednávku');
select is((select count(*)::int from wines where slug = 'vino-c'), 1, 'p1 vidí katalóg vinárstva, kde je schválená');
select lives_ok($$update customer_links set status = 'approved', discount_rate = 0.5 where user_id = tests.u('p1@t')$$, 'pokus o vlastnú zľavu');
select is((select discount_rate from customer_links where user_id = tests.u('p1@t')), null::numeric, 'p1 si zľavu nezmení');
select throws_ok('select join_code from wineries', '42501', null, 'p1 nevidí join_code');

-- Owner c1
select tests.as_user(tests.u('c1@t'));
select throws_ok($$delete from winery_members where user_id = tests.u('c1@t')$$, 'P0001', null, 'posledného ownera nejde odobrať');

-- Cudzí x
select tests.as_user(tests.u('x@t'));
select is((select count(*)::int from orders), 0, 'cudzí nevidí objednávky');
select is((select count(*)::int from customer_links), 0, 'cudzí nevidí odberateľov');
select is((select count(*)::int from organizations), 0, 'cudzí nevidí firmy');
select lives_ok($$insert into organizations (name, ico) values ('Nová', '33333333')$$, 'prihlásený založí firmu');
select is((select role::text from org_members where org_id = tests.o('33333333')), 'owner', 'zakladateľ firmy je owner');

select tests.as_owner();
select is((select price from wines where slug = 'vino-c'), 1000, 'a1 nezmenil víno cudzieho vinárstva');

select * from finish();
rollback;
