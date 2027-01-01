-- Pozvánka pre zákazníka bez e-mailu: prijme ju ktokoľvek prihlásený, len raz. Tím a firma bez e-mailu nejdú.
begin;
select plan(6);

do $$
begin
  perform tests.create_user(e) from unnest(array['oi-o@t', 'oi-a@t', 'oi-b@t']) e;
  insert into wineries (slug, name, short_name, order_prefix, visibility) values ('w-oi', 'OI', 'OI', 'OI', 'invite');
  insert into winery_members values (tests.w('w-oi'), tests.u('oi-o@t'), 'owner');
end $$;

select tests.as_user(tests.u('oi-o@t'));
select throws_ok($$select create_invitation('winery_admin', '', tests.w('w-oi'), null, 'staff')$$, '22023', null, 'pozvánka do tímu musí mať e-mail');
create temporary table tok (t text) on commit drop;
grant all on tok to authenticated;
insert into tok select create_invitation('customer', '', tests.w('w-oi'), null, '');
select ok((select length(t) > 20 from tok), 'pozvánka pre zákazníka bez e-mailu sa vytvorí');
select tests.as_user(tests.u('oi-a@t'));
select is((select (accept_invitation((select t from tok))) ->> 'kind'), 'customer', 'prijme ju ktokoľvek prihlásený');
select is((select status::text from customer_links where winery_id = tests.w('w-oi') and user_id = auth.uid()), 'approved', 'zákazník je schválený aj vo vinárstve na pozvánku');
select tests.as_user(tests.u('oi-b@t'));
select throws_ok($$select accept_invitation((select t from tok))$$, '22023', null, 'druhý raz sa použiť nedá');
select tests.as_user(tests.u('oi-o@t'));
select lives_ok($$select create_invitation('customer', 'Zakaznik@Example.com', tests.w('w-oi'), null, '')$$, 'pozvánka s e-mailom funguje ďalej');

select * from finish();
rollback;
