begin;
select plan(25);

select has_table(t) from unnest(array['wineries','winery_members','wines','stock_moves','delivery_regions','pickup_hours',
  'organizations','org_members','customer_links','orders','order_events','invitations','platform_admins']) t;
select col_is_unique('organizations', 'ico');
select enum_has_labels('order_status', array['new','preparing','ready','shipped','done','cancelled']);
select enum_has_labels('member_role', array['owner','staff']);

insert into wineries (slug, name, short_name, order_prefix) values ('test-a', 'Test A', 'A', 'TA');
select throws_ok($$insert into wineries (slug, name, short_name, order_prefix, company_discount) values ('test-b', 'B', 'B', 'TB', 0.12)$$, '23514', null, 'company_discount mimo množiny');
select throws_ok($$insert into wineries (slug, name, short_name, order_prefix) values ('Zlý Slug', 'B', 'B', 'TB')$$, '23514', null, 'slug len a-z0-9-');
select throws_ok($$insert into organizations (name, ico) values ('X', '1234')$$, '23514', null, 'IČO má 8 číslic');
select lives_ok($$insert into organizations (name, ico) values ('Bistro', '12345678')$$, 'platná firma');
select throws_ok($$insert into organizations (name, ico) values ('Iné Bistro', '12345678')$$, '23505', null, 'IČO je jedinečné');
select throws_ok($$insert into wines (winery_id, slug, name, category, price, taste) select id, 'x', 'X', 'biele', 0, '{}' from wineries where slug='test-a'$$, '23514', null, 'cena > 0');
select lives_ok($$insert into wines (winery_id, slug, name, category, price, taste, stock) select id, 'rizling', 'Rizling', 'biele', 1105, '{}', 0 from wineries where slug='test-a'$$, 'platné víno');
select is((select available from wines where slug = 'rizling'), false, 'stock 0 → nedostupné');
select throws_ok($$insert into customer_links (winery_id, user_id, org_id) select w.id, gen_random_uuid(), o.id from wineries w, organizations o limit 1$$, '23514', null, 'odberateľ je osoba ALEBO firma');

select * from finish();
rollback;
