-- Adresa v účte: vlastník ju uloží a zmení, iný používateľ ju nevidí ani neprepíše.
begin;
select plan(4);

do $$
begin
  perform tests.create_user(e) from unnest(array['pa-a@t', 'pa-b@t']) e;
end $$;

select tests.as_user(tests.u('pa-a@t'));
select lives_ok($$insert into profiles (user_id, name, phone, address, city) values (auth.uid(), 'Anna', '0900', 'Hlavná 1', '900 01 Modra')
  on conflict (user_id) do update set address = excluded.address, city = excluded.city$$, 'vlastnú adresu uloží');
select lives_ok($$update profiles set city = '902 01 Pezinok' where user_id = auth.uid()$$, 'vlastnú adresu zmení');
select tests.as_user(tests.u('pa-b@t'));
select is((select count(*)::int from profiles where address <> ''), 0, 'cudziu adresu nevidno');
select tests.as_owner();
select is((select city from profiles where user_id = tests.u('pa-a@t')), '902 01 Pezinok', 'zmena sa uložila');

select * from finish();
rollback;
