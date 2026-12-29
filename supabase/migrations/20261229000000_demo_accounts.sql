-- Pilot: testovacie (demo) účty na prechádzanie appky. Heslá nie sú v repe (len bcrypt hash),
-- prihlasovacie odkazy má Jaro. PRED OSTRÝM SPUSTENÍM ZMAZAŤ: select public._demo_remove();

-- Založí potvrdeného používateľa s heslom (bcrypt hash) a profilom. Idempotentné.
create function public._demo_user(p_id uuid, p_email text, p_hash text, p_name text, p_phone text default '')
returns uuid language plpgsql security definer set search_path = public, auth as $$
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change_token_current, email_change,
    phone_change, phone_change_token, reauthentication_token)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email, p_hash, now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '', '', '')
  on conflict (id) do update set encrypted_password = excluded.encrypted_password;
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (p_id::text, p_id, jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true), 'email', now(), now(), now())
  on conflict (provider_id, provider) do nothing;
  insert into profiles (user_id, name, phone) values (p_id, p_name, p_phone)
  on conflict (user_id) do update set name = excluded.name, phone = excluded.phone;
  return p_id;
end $$;
revoke all on function public._demo_user(uuid, text, text, text, text) from public, anon, authenticated;

-- Demo osoby a ich vzťahy k vinárstvam. Beží len tam, kde už sú vinárstva (produkcia; lokálne po seede).
create function public._demo_setup() returns void
language plpgsql security definer set search_path = public as $$
declare
  pomfy uuid := (select id from wineries where slug = 'pomfy');
  hora uuid := (select id from wineries where slug = 'nova-hora');
  ba uuid := (select id from delivery_regions where winery_id = (select id from wineries where slug = 'pomfy') and code = 'bratislava');
  bistro uuid := '0000d000-0000-4000-8000-0000000000b1';
begin
  if pomfy is null or hora is null then return; end if;
  perform _demo_user('0000d000-0000-4000-8000-000000000001', 'demo-majitel-pomfy@example.com', '$2a$10$.AywxRIQj/EZj3k9dr6SYu2Wd4UPIg7vtrH.kY0qGeZCEPYIzL/Hm', 'Martin (demo majiteľ Pomfy)', '+421 900 000 001');
  perform _demo_user('0000d000-0000-4000-8000-000000000002', 'demo-sklad-pomfy@example.com', '$2a$10$1Inw7iYO0pQULmt0UDZ0subepgzK8mGbnrP/PFbg17ZT073eVQ90i', 'Tomáš (demo skladník Pomfy)', '+421 900 000 002');
  perform _demo_user('0000d000-0000-4000-8000-000000000003', 'demo-majitel-novahora@example.com', '$2a$10$tOYRXGNSKigvZo6PWGZ9fuaKts/H6DJzEHYBtl3ZulwrJscBYzMwq', 'Eva (demo majiteľka Nová Hora)', '+421 900 000 003');
  perform _demo_user('0000d000-0000-4000-8000-000000000004', 'demo-jana@example.com', '$2a$10$6LndGc8GWqeEu088KRoRXeRIQEcuFpUen5NFMW1EELLc4uwfBu6lS', 'Jana Nováková', '+421 900 000 004');
  perform _demo_user('0000d000-0000-4000-8000-000000000005', 'demo-peter@example.com', '$2a$10$T0hI533b9bDgUPv2g1cvUuIH/NdqG5.sXn6ufc3WPIzsDhYlM6TRu', 'Peter Kováč', '+421 900 000 005');
  perform _demo_user('0000d000-0000-4000-8000-000000000006', 'demo-marek@example.com', '$2a$10$vXmX.led/9cw/CsYkjBTuOLm/61fChRsEODRyIV1KWEcVed/c9lWS', 'Marek Bielik', '+421 900 000 006');

  insert into winery_members (winery_id, user_id, role) values
    (pomfy, '0000d000-0000-4000-8000-000000000001', 'owner'),
    (pomfy, '0000d000-0000-4000-8000-000000000002', 'staff'),
    (hora, '0000d000-0000-4000-8000-000000000003', 'owner')
  on conflict do nothing;

  insert into organizations (id, name, ico, dic, address, city)
  values (bistro, 'Bistro Pod Hradom s.r.o. (demo)', '99000001', '2199000001', 'Hradná 12', 'Bratislava')
  on conflict (id) do nothing;
  insert into org_members (org_id, user_id, role) values (bistro, '0000d000-0000-4000-8000-000000000006', 'owner')
  on conflict do nothing;

  -- Jana: bežná zákazníčka oboch vinárstiev (štandard 0 %). Peter: Pomfy s individuálnou zľavou 10 %.
  -- Bistro: Pomfy schválené, 15 %, rozvoz Bratislava; Nová Hora čaká na schválenie.
  insert into customer_links (winery_id, user_id, status, discount_rate) values
    (pomfy, '0000d000-0000-4000-8000-000000000004', 'approved', null),
    (hora, '0000d000-0000-4000-8000-000000000004', 'approved', null),
    (pomfy, '0000d000-0000-4000-8000-000000000005', 'approved', 0.10)
  on conflict do nothing;
  insert into customer_links (winery_id, org_id, status, discount_rate, region_id) values
    (pomfy, bistro, 'approved', 0.15, ba),
    (hora, bistro, 'pending', null, null)
  on conflict do nothing;
end $$;
revoke all on function public._demo_setup() from public, anon, authenticated;

-- Pred ostrým spustením: zmaže demo objednávky, demo osoby a demo firmu.
-- Vinárstvo musí mať dovtedy skutočného ownera (inak zastaví keep_last_owner).
create function public._demo_remove() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  delete from orders where org_id = '0000d000-0000-4000-8000-0000000000b1'
    or placed_by::text like '0000d000-0000-4000-8000-00000000000_';
  delete from organizations where id = '0000d000-0000-4000-8000-0000000000b1';
  delete from auth.users where id::text like '0000d000-0000-4000-8000-00000000000_';
end $$;
revoke all on function public._demo_remove() from public, anon, authenticated;

select public._demo_setup();
