-- Seed (supabase/seed.sql) sa načíta pri db reset. Idempotenciu stráži tests/seed.test.mjs (každý insert má on conflict do nothing).
begin;
select plan(8);
select is((select count(*)::int from wines where winery_id = (select id from wineries where slug = 'pomfy')), 15, 'Pomfy má 15 vín');
select is((select count(*)::int from wines where winery_id = (select id from wineries where slug = 'nova-hora')), 4, 'Nová Hora má 4 vína');
select is((select count(*)::int from delivery_regions where winery_id = (select id from wineries where slug = 'pomfy')), 5, 'Pomfy má 5 regiónov rozvozu');
select is((select days from delivery_regions where code = 'bratislava' and winery_id = (select id from wineries where slug = 'pomfy')), '{2,5}'::int[], 'Bratislava ut a pi');
select is((select closes from pickup_hours where weekday = 6 and winery_id = (select id from wineries where slug = 'pomfy')), '12:00'::time, 'v sobotu odber do 12:00');
select is((select order_prefix from wineries where slug = 'pomfy'), 'PMF', 'predpona objednávok PMF');
select is((select company_discount from wineries where slug = 'pomfy'), 0::numeric, 'štandardná zľava 0 %');
select ok((select bool_and(available) from wines where slug like 'rizling-rynsky%' or slug = 'cabernet-sauvignon-2022-suche-075l'), 'dostupné vína sú available');
select * from finish();
rollback;
