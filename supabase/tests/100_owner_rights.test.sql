-- Staff vybavuje objednávky a sklad, nastavenia, ceny a zľavy mení len owner. Prehľad predaja s osobami a firmami.
begin;
select plan(14);

do $$
begin
  perform tests.create_user(e) from unnest(array['or-o@t', 'or-s@t', 'or-p@t', 'or-f@t']) e;
  insert into wineries (slug, name, short_name, order_prefix, visibility) values ('w-or', 'OR', 'OR', 'OR', 'public');
  insert into winery_members values (tests.w('w-or'), tests.u('or-o@t'), 'owner'), (tests.w('w-or'), tests.u('or-s@t'), 'staff');
  insert into organizations (name, ico) values ('FOR', '80000000');
  insert into org_members values (tests.o('80000000'), tests.u('or-f@t'), 'owner');
  insert into customer_links (winery_id, user_id, status) values (tests.w('w-or'), tests.u('or-p@t'), 'approved');
  insert into customer_links (winery_id, org_id, status) values (tests.w('w-or'), tests.o('80000000'), 'approved');
  insert into wines (winery_id, slug, name, category, price, stock) values
    (tests.w('w-or'), 'or-1', 'Rizling', 'biele', 1000, 100), (tests.w('w-or'), 'or-2', 'Frankovka', 'cervene', 2000, 100);
  insert into pickup_hours (winery_id, weekday, opens, closes) select tests.w('w-or'), d, '09:00', '17:00' from generate_series(0, 6) d;
end $$;

-- Staff
select tests.as_user(tests.u('or-s@t'));
select throws_ok($$update wines set price = 1 where slug = 'or-1'$$, '42501', null, 'staff nezmení cenu vína');
select lives_ok($$update wines set in_stock = false where slug = 'or-2'$$, 'staff označí víno ako vypredané');
select is(record_stock(tests.wine('or-1'), 'receipt', 10, ''), 110, 'staff zapíše príjem na sklad');
select throws_ok($$update customer_links set discount_rate = 0.3 where user_id = tests.u('or-p@t')$$, '42501', null, 'staff nezmení zľavu');
select lives_ok($$update customer_links set status = 'blocked' where user_id = tests.u('or-p@t')$$, 'staff zablokuje odberateľa');
update customer_links set status = 'approved' where user_id = tests.u('or-p@t');
update wineries set name = 'Hack' where id = tests.w('w-or');
select tests.as_owner();
select is((select name from wineries where id = tests.w('w-or')), 'OR', 'staff nezmení nastavenia vinárstva');
select tests.as_user(tests.u('or-s@t'));
select throws_ok($$insert into wines (winery_id, slug, name, category, price) values (tests.w('w-or'), 'or-x', 'X', 'biele', 500)$$, '42501', null, 'staff nepridá víno');

-- Owner
select tests.as_user(tests.u('or-o@t'));
select lives_ok($$update wines set price = 1100 where slug = 'or-1'$$, 'owner zmení cenu');
select lives_ok($$update customer_links set discount_rate = 0.1 where org_id = tests.o('80000000')$$, 'owner nastaví zľavu firme');
select lives_ok($$update wineries set cutoff_hour = 15 where id = tests.w('w-or')$$, 'owner zmení nastavenia');

-- Objednávky: osoba 3 × Rizling, firma 2 × Frankovka so zľavou 10 %
select tests.as_user(tests.u('or-p@t'));
select place_order(tests.w('w-or'), jsonb_build_object(tests.wine('or-1')::text, 3), jsonb_build_object('type', 'pickup', 'date', tests.today()::text));
select tests.as_user(tests.u('or-f@t'));
select place_order(tests.w('w-or'), jsonb_build_object(tests.wine('or-2')::text, 2), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('80000000'));

select tests.as_user(tests.u('or-s@t'));
select is((select (r -> 'days' -> 0 ->> 'p_orders')::int + (r -> 'days' -> 0 ->> 'c_orders')::int * 10
  from sales_report(tests.w('w-or'), tests.today(), tests.today()) r), 11, 'deň: 1 objednávka osoby a 1 firmy');
select is((select string_agg(x ->> 'seg' || ':' || (x ->> 'name') || ':' || (x ->> 'bottles') || ':' || (x ->> 'revenue'), ',' order by x ->> 'seg')
  from sales_report(tests.w('w-or'), tests.today(), tests.today()) r, jsonb_array_elements(r -> 'wines') x),
  'c:Frankovka:2:3600,p:Rizling:3:3300', 'vína po segmentoch, tržba po zľave');
select throws_ok($$select sales_report(tests.w('w-or'), tests.today(), tests.today() - 1)$$, '22023', null, 'koniec pred začiatkom');
select tests.as_user(tests.u('or-p@t'));
select throws_ok($$select sales_report(tests.w('w-or'), tests.today(), tests.today())$$, '42501', null, 'zákazník prehľad nevidí');

select * from finish();
rollback;
