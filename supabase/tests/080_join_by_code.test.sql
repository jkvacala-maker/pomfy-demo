-- Pridanie len kódom: nájde vinárstvo podľa kódu (bez ohľadu na veľkosť písmen), zlý kód odmietne, kód je jedinečný.
begin;
select plan(6);

do $$
begin
  perform tests.create_user('jc-a@t');
  insert into wineries (slug, name, short_name, order_prefix, visibility, join_code) values
    ('w-jc', 'JC', 'JC', 'JC', 'code', 'Vino-JC'),
    ('w-jc-inv', 'JC2', 'JC2', 'JCB', 'invite', 'POZVANKA1');
end $$;

select throws_ok($$insert into wineries (slug, name, short_name, order_prefix, join_code) values ('w-jc-dup', 'D', 'D', 'JCD', ' vino-jc ')$$,
  '23505', null, 'rovnaký kód nemôžu mať dve vinárstva');
select tests.as_user(tests.u('jc-a@t'));
select throws_ok($$select join_by_code('ZLY-KOD')$$, '22023', null, 'neznámy kód');
select is((select join_by_code(' vino-jc ') ->> 'slug'), 'w-jc', 'kód nájde vinárstvo aj s medzerami a malými písmenami');
select is((select join_by_code('VINO-JC') ->> 'status'), 'approved', 'opakované pridanie vráti existujúci prístup');
select throws_ok($$select join_by_code('POZVANKA1')$$, '42501', null, 'vinárstvo na pozvánku sa kódom nepridá');
select tests.as_anon();
select throws_ok($$select join_by_code('VINO-JC')$$, '42501', null, 'neprihlásený nemôže');

select * from finish();
rollback;
