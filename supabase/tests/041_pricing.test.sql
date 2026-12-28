-- GENEROVANÉ: node tools/price_fixtures.mjs > supabase/tests/041_pricing.test.sql (needitovať ručne).
-- Ceny z databázy (place_order) sa musia zhodovať s výpočtom appky (orders.js).
begin;
select plan(9);
do $$
begin
  perform tests.create_user(e) from unnest(array['px-p@t', 'px-f@t']) e;
  insert into wineries (slug, name, short_name, order_prefix, visibility, company_discount) values ('w-px', 'PX', 'PX', 'PX', 'public', 0), ('w-px10', 'PX10', 'PXT', 'PXT', 'public', 0.10);
  insert into organizations (name, ico) values ('PX', '60000000');
  insert into org_members values (tests.o('60000000'), tests.u('px-f@t'), 'owner');
  insert into wines (winery_id, slug, name, category, price) select w.id, v.slug || case when w.slug = 'w-px10' then '-t' else '' end, v.name, 'biele', v.price
    from wineries w, (values ('px-1', 'Rizling', 1105), ('px-2', 'Cabernet', 3000), ('px-3', 'Frizzante', 795)) v (slug, name, price) where w.slug in ('w-px', 'w-px10');
  insert into pickup_hours (winery_id, weekday, opens, closes) select w.id, d, '09:00', '17:00' from wineries w, generate_series(0, 6) d where w.slug in ('w-px', 'w-px10');
  insert into customer_links (winery_id, user_id, status) select id, tests.u('px-p@t'), 'approved' from wineries where slug in ('w-px', 'w-px10');
  insert into customer_links (winery_id, org_id, status) select id, tests.o('60000000'), 'approved' from wineries where slug in ('w-px', 'w-px10');
end $$;
select tests.as_owner();
update customer_links set discount_rate = null where winery_id = tests.w('w-px') and user_id = tests.u('px-p@t');
select tests.as_user(tests.u('px-p@t'));
select is((select (place_order(tests.w('w-px'), jsonb_build_object(tests.wine('px-1')::text, 2), jsonb_build_object('type', 'courier', 'address', 'A', 'city', 'B'))).totals),
  '{"bottles":2,"subtotal":2210,"discountRate":0,"discount":0,"shipping":490,"gross":2700,"net":2195,"vat":505}'::jsonb, 'osoba kuriér pod hranicou');
select tests.as_owner();
update customer_links set discount_rate = null where winery_id = tests.w('w-px') and user_id = tests.u('px-p@t');
select tests.as_user(tests.u('px-p@t'));
select is((select (place_order(tests.w('w-px'), jsonb_build_object(tests.wine('px-1')::text, 3, tests.wine('px-2')::text, 2), jsonb_build_object('type', 'courier', 'address', 'A', 'city', 'B'))).totals),
  '{"bottles":5,"subtotal":9315,"discountRate":0,"discount":0,"shipping":0,"gross":9315,"net":7573,"vat":1742}'::jsonb, 'osoba kuriér nad hranicou');
select tests.as_owner();
update customer_links set discount_rate = 0.3 where winery_id = tests.w('w-px') and user_id = tests.u('px-p@t');
select tests.as_user(tests.u('px-p@t'));
select is((select (place_order(tests.w('w-px'), jsonb_build_object(tests.wine('px-2')::text, 3), jsonb_build_object('type', 'courier', 'address', 'A', 'city', 'B'))).totals),
  '{"bottles":3,"subtotal":9000,"discountRate":0.3,"discount":2700,"shipping":490,"gross":6790,"net":5520,"vat":1270}'::jsonb, 'osoba 30 % stiahne pod hranicu');
select tests.as_owner();
update customer_links set discount_rate = 0.15 where winery_id = tests.w('w-px') and user_id = tests.u('px-p@t');
select tests.as_user(tests.u('px-p@t'));
select is((select (place_order(tests.w('w-px'), jsonb_build_object(tests.wine('px-1')::text, 3, tests.wine('px-3')::text, 1), jsonb_build_object('type', 'pickup', 'date', tests.today()::text))).totals),
  '{"bottles":4,"subtotal":4110,"discountRate":0.15,"discount":617,"shipping":0,"gross":3493,"net":2840,"vat":653}'::jsonb, 'osoba 15 % zaokrúhlenie');
select tests.as_owner();
update customer_links set discount_rate = null where winery_id = tests.w('w-px') and org_id = tests.o('60000000');
select tests.as_user(tests.u('px-f@t'));
select is((select (place_order(tests.w('w-px'), jsonb_build_object(tests.wine('px-1')::text, 12, tests.wine('px-3')::text, 6), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('60000000'))).totals),
  '{"bottles":18,"subtotal":18030,"discountRate":0,"discount":0,"shipping":0,"gross":18030,"net":14659,"vat":3371}'::jsonb, 'firma bez zľavy');
select tests.as_owner();
update customer_links set discount_rate = 0.25 where winery_id = tests.w('w-px') and org_id = tests.o('60000000');
select tests.as_user(tests.u('px-f@t'));
select is((select (place_order(tests.w('w-px'), jsonb_build_object(tests.wine('px-1')::text, 6, tests.wine('px-2')::text, 6), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('60000000'))).totals),
  '{"bottles":12,"subtotal":24630,"discountRate":0.25,"discount":6158,"shipping":0,"gross":18472,"net":15018,"vat":3454}'::jsonb, 'firma 25 %');
select tests.as_owner();
update customer_links set discount_rate = 0.5 where winery_id = tests.w('w-px') and org_id = tests.o('60000000');
select tests.as_user(tests.u('px-f@t'));
select is((select (place_order(tests.w('w-px'), jsonb_build_object(tests.wine('px-3')::text, 7), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('60000000'))).totals),
  '{"bottles":7,"subtotal":5565,"discountRate":0.5,"discount":2783,"shipping":0,"gross":2782,"net":2262,"vat":520}'::jsonb, 'firma 50 %');
select tests.as_owner();
update customer_links set discount_rate = null where winery_id = tests.w('w-px10') and org_id = tests.o('60000000');
select tests.as_user(tests.u('px-f@t'));
select is((select (place_order(tests.w('w-px10'), jsonb_build_object(tests.wine('px-1-t')::text, 6), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('60000000'))).totals),
  '{"bottles":6,"subtotal":6630,"discountRate":0.1,"discount":663,"shipping":0,"gross":5967,"net":4851,"vat":1116}'::jsonb, 'firma štandard vinárstva 10 %');
select tests.as_owner();
update customer_links set discount_rate = 0 where winery_id = tests.w('w-px10') and org_id = tests.o('60000000');
select tests.as_user(tests.u('px-f@t'));
select is((select (place_order(tests.w('w-px10'), jsonb_build_object(tests.wine('px-1-t')::text, 6), jsonb_build_object('type', 'pickup', 'date', tests.today()::text), tests.o('60000000'))).totals),
  '{"bottles":6,"subtotal":6630,"discountRate":0,"discount":0,"shipping":0,"gross":6630,"net":5390,"vat":1240}'::jsonb, 'firma individuálne 0 % prebije štandard 10 %');
select * from finish();
rollback;
