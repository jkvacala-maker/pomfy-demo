-- Objednávka cez server: ceny, termíny, sklad, príprava, zrušenie, prehľad predaja.
-- Vinárstvo TW (public): s1 = owner; firma F1 (f1) schválená s regiónom (rozvoz len v stredu); firma F2 (f2) čaká; p1, p2 osoby bez vzťahu.
begin;
select plan(38);

do $$
begin
  perform tests.create_user(e) from unnest(array['s1@t', 'f1@t', 'f2@t', 'p1@t', 'p2@t']) e;
  insert into wineries (slug, name, short_name, order_prefix, visibility) values ('w-ord', 'Test W', 'TW', 'TW', 'public');
  insert into winery_members values (tests.w('w-ord'), tests.u('s1@t'), 'owner');
  insert into wines (winery_id, slug, name, category, price, stock, in_stock) values
    (tests.w('w-ord'), 'wa', 'Rizling', 'biele', 1000, 10, true),
    (tests.w('w-ord'), 'wb', 'Frankovka', 'cervene', 2000, null, true),
    (tests.w('w-ord'), 'wc', 'Vypredané', 'biele', 1500, null, false);
  insert into delivery_regions (winery_id, code, name, days, windows) values (tests.w('w-ord'), 'ba', 'Bratislava', '{3}', '["8:00 – 11:00", "13:00 – 16:00"]');
  insert into pickup_hours (winery_id, weekday, opens, closes) select tests.w('w-ord'), d, '09:00', '17:00' from generate_series(0, 6) d;
  insert into organizations (name, ico, address, city) values ('F1 Bistro', '51111111', 'Hlavná 1', 'Pezinok'), ('F2', '52222222', '', '');
  insert into org_members values (tests.o('51111111'), tests.u('f1@t'), 'owner'), (tests.o('52222222'), tests.u('f2@t'), 'owner');
  insert into customer_links (winery_id, org_id, status, region_id) values
    (tests.w('w-ord'), tests.o('51111111'), 'approved', (select id from delivery_regions where code = 'ba' and winery_id = tests.w('w-ord'))),
    (tests.w('w-ord'), tests.o('52222222'), 'pending', null);
end $$;

-- Firma F1: rozvoz v stredu
select tests.as_user(tests.u('f1@t'));
select lives_ok(format($$select place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wa')::text, 6, tests.wine('wb')::text, 6),
  jsonb_build_object('type', 'delivery', 'date', %L, 'window', '8:00 – 11:00'), tests.o('51111111'))$$, tests.next_day('{3}', 2)), 'firma objedná rozvoz');
select is((select number from orders where placed_by = tests.u('f1@t')), 'TW-00001', 'číslo objednávky z predpony a poradia');
select is((select totals from orders where number = 'TW-00001'),
  '{"bottles": 12, "subtotal": 18000, "discountRate": 0, "discount": 0, "shipping": 0, "gross": 18000, "net": 14634, "vat": 3366}'::jsonb, 'súčty firmy bez zľavy');
select is(tests.stock('wa'), 4, 'objednávka odpočíta sklad (10 - 6)');
select is(tests.order_move('TW-00001', 'order'), -6, 'pohyb skladu pri objednávke');
select is((select customer ->> 'companyName' from orders where number = 'TW-00001'), 'F1 Bistro', 'v objednávke je firma');
select is((select fulfilment ->> 'city' from orders where number = 'TW-00001'), 'Pezinok', 'adresa rozvozu z firmy');
select is((select count(*)::int from order_events where order_id = tests.order_id('TW-00001') and status = 'new'), 1, 'história: nová');
select throws_ok($$select place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wa')::text, 5), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('51111111'))$$,
  'P0001', null, 'nedostatok fliaš');
select is(tests.stock('wa'), 4, 'pri nedostatku sa sklad nezmení');
select throws_ok($$select place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wc')::text, 6), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('51111111'))$$,
  '22023', null, 'vypredané víno nejde objednať');
select throws_ok(format($$select place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wb')::text, 6), jsonb_build_object('type', 'delivery', 'date', %L, 'window', '8:00 – 11:00'), tests.o('51111111'))$$, tests.next_day('{4}', 2)),
  '22023', null, 'rozvoz v deň mimo regiónu');
select throws_ok($$select place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wb')::text, 6), jsonb_build_object('type', 'delivery', 'date', tests.today()::text, 'window', '8:00 – 11:00'), tests.o('51111111'))$$,
  '22023', null, 'rozvoz dnes je po uzávierke');
select throws_ok(format($$select place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wb')::text, 6), jsonb_build_object('type', 'delivery', 'date', %L, 'window', '20:00 – 21:00'), tests.o('51111111'))$$, tests.next_day('{3}', 2)),
  '22023', null, 'neplatné časové okno');
select throws_ok($$select place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wb')::text, 6), jsonb_build_object('type', 'courier', 'address', 'X', 'city', 'Y'), tests.o('51111111'))$$,
  '22023', null, 'firma neobjednáva kuriérom');
select throws_ok($$select place_order(tests.w('w-ord'), '{}'::jsonb, jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('51111111'))$$,
  '22023', null, 'prázdna objednávka');

-- Firma F2 čaká na schválenie: ako firma nie, osobne áno (vinárstvo je verejné)
select tests.as_user(tests.u('f2@t'));
select throws_ok($$select place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wb')::text, 6), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('52222222'))$$,
  '42501', null, 'firma čakajúca na schválenie neobjedná');
select is((select (place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wb')::text, 1), jsonb_build_object('type', 'courier', 'address', 'Kvetná 1', 'city', 'Trnava'))).totals ->> 'gross'),
  '2490', 'osoba: kuriér 4,90 pod hranicou dopravy zadarmo');

-- Osoba p1: odber
select tests.as_user(tests.u('p1@t'));
select is((select (place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wb')::text, 4), jsonb_build_object('type', 'pickup', 'date', tests.today()::text, 'window', '9:00 – 17:00'))).number),
  'TW-00003', 'osoba objedná odber');
select throws_ok($$select place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wb')::text, 1), jsonb_build_object('type', 'courier', 'city', 'Trnava'))$$,
  '22023', null, 'kuriér bez adresy');

-- Staff nastaví F1 zľavu 25 %
select tests.as_user(tests.u('s1@t'));
update customer_links set discount_rate = 0.25 where org_id = tests.o('51111111');
select tests.as_user(tests.u('f1@t'));
select is((select (place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wb')::text, 6), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('51111111'))).totals ->> 'gross'),
  '9000', 'zľava odberateľa 25 % na celú objednávku');
select throws_ok($$select toggle_picked(tests.order_id('TW-00001'), tests.wine('wa')::text)$$, '42501', null, 'zákazník neodklikáva prípravu');

-- Staff pripraví a odošle TW-00001
select tests.as_user(tests.u('s1@t'));
select throws_ok($$select advance_order(tests.order_id('TW-00001'))$$, '22023', null, 'Pripravené až po odkliknutí všetkého');
select is((select (toggle_picked(tests.order_id('TW-00001'), tests.wine('wa')::text)).status::text), 'preparing', 'prvé odkliknutie → pripravuje sa');
select is((select (toggle_picked(tests.order_id('TW-00001'), tests.wine('wb')::text)).status::text), 'preparing', 'druhé odkliknutie');
select is((select (advance_order(tests.order_id('TW-00001'))).status::text), 'ready', 'pripravené');
select is((select (advance_order(tests.order_id('TW-00001'))).status::text), 'shipped', 'rozvoz → na ceste');
select is((select (advance_order(tests.order_id('TW-00001'))).status::text), 'done', 'doručené');
select throws_ok($$select advance_order(tests.order_id('TW-00001'))$$, '22023', null, 'po doručení už nič');
select throws_ok($$select cancel_order(tests.order_id('TW-00001'), 'neskoro')$$, '22023', null, 'doručenú nejde zrušiť');

-- Zrušenie: zákazník svoju novú, staff aj rozpracovanú (vráti sklad)
select tests.as_user(tests.u('p2@t'));
select throws_ok($$select cancel_order(tests.order_id('TW-00003'), '')$$, '42501', null, 'cudzí nezruší objednávku');
select tests.as_user(tests.u('p1@t'));
select is((select (cancel_order(tests.order_id('TW-00003'), 'zmena plánu')).status::text), 'cancelled', 'zákazník zruší novú objednávku');
select tests.as_user(tests.u('f1@t'));
select is((select (place_order(tests.w('w-ord'), jsonb_build_object(tests.wine('wa')::text, 2), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('51111111'))).number), 'TW-00005', 'ďalšia objednávka');
select tests.as_user(tests.u('s1@t'));
select toggle_picked(tests.order_id('TW-00005'), tests.wine('wa')::text);
select tests.as_user(tests.u('f1@t'));
select throws_ok($$select cancel_order(tests.order_id('TW-00005'), '')$$, '42501', null, 'zákazník nezruší rozpracovanú');
select tests.as_user(tests.u('s1@t'));
select lives_ok($$select cancel_order(tests.order_id('TW-00005'), 'chýba etiketa')$$, 'staff zruší rozpracovanú');
select is(tests.stock('wa'), 4, 'zrušenie vráti fľaše (4 - 2 + 2)');
select is(tests.order_move('TW-00005', 'cancel'), 2, 'pohyb skladu pri zrušení');

-- Prehľad predaja: dnes 3 platné objednávky (TW-1, 2, 4), zrušené sa nerátajú
select is((select row(orders, bottles, gross)::text from sales_daily(tests.w('w-ord'), 7) where day = tests.today()),
  '(3,19,29490)', 'denný prehľad bez zrušených');

select * from finish();
rollback;
