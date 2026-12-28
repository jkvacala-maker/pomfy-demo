-- Pomocné funkcie pre testy (schéma tests, len v lokálnej testovacej DB). Tento súbor sa necommituje v transakcii zámerne.
create schema if not exists tests;
grant usage on schema tests to anon, authenticated;

create or replace function tests.create_user(p_email text) returns uuid language plpgsql security definer as $$
declare uid uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email, '{}', '{}', now(), now());
  return uid;
end $$;

create or replace function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;

create or replace function tests.as_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
end $$;

create or replace function tests.as_owner() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Vyhľadanie id podľa e-mailu / slugu / IČO (security definer, aby fungovali aj pod rolou používateľa).
create or replace function tests.u(p_email text) returns uuid language sql stable security definer as $$ select id from auth.users where email = p_email $$;
create or replace function tests.w(p_slug text) returns uuid language sql stable security definer as $$ select id from public.wineries where slug = p_slug $$;
create or replace function tests.o(p_ico text) returns uuid language sql stable security definer as $$ select id from public.organizations where ico = p_ico $$;
create or replace function tests.wine(p_slug text) returns uuid language sql stable security definer as $$ select id from public.wines where slug = p_slug $$;

grant execute on all functions in schema tests to anon, authenticated;

select plan(2);
select has_schema('public');
select has_schema('tests');
select * from finish();
