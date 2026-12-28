-- Serverové operácie: objednávka (ceny, termín, sklad), príprava, zrušenie, pozvánky, pridanie k vinárstvu,
-- profil, zmazanie účtu, prehľad predaja. Klient zapisuje len cez tieto funkcie.
-- Chyby: 42501 = bez práva, 22023 = neplatný vstup, P0001 = obchodné pravidlo.

alter table wineries add column order_seq integer not null default 0;

-- Profil používateľa (meno, telefón do objednávky)
create table profiles (
  user_id uuid primary key references auth.users on delete cascade,
  name text not null default '' check (length(name) <= 120),
  phone text not null default '' check (length(phone) <= 40),
  updated_at timestamptz not null default now()
);
alter table profiles enable row level security;
revoke all on profiles from anon, authenticated;
-- upsert z appky (on conflict do update) nastavuje aj user_id; zmenu na cudzie id zastaví policy.
grant select, insert (user_id, name, phone), update (user_id, name, phone) on profiles to authenticated;
create policy profiles_own on profiles for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Objednávka -------------------------------------------------------------------
create function public.place_order(p_winery uuid, p_items jsonb, p_fulfilment jsonb, p_org uuid default null)
returns orders language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_w wineries%rowtype;
  v_link customer_links%rowtype;
  v_org organizations%rowtype;
  v_prof profiles%rowtype;
  v_f jsonb := coalesce(p_fulfilment, '{}'::jsonb);
  v_type fulfilment_type;
  v_date date;
  v_today date := (now() at time zone 'Europe/Bratislava')::date;
  v_hour integer := extract(hour from now() at time zone 'Europe/Bratislava');
  v_reg delivery_regions%rowtype;
  v_rate numeric;
  v_key text;
  v_val jsonb;
  v_qty integer;
  v_wine wines%rowtype;
  v_wine_id uuid;
  v_lines jsonb := '[]'::jsonb;
  v_line jsonb;
  v_subtotal integer := 0;
  v_bottles integer := 0;
  v_discount integer;
  v_goods integer;
  v_shipping integer := 0;
  v_gross integer;
  v_net integer;
  v_seq integer;
  v_stock integer;
  v_fulfil jsonb;
  v_o orders%rowtype;
begin
  if v_uid is null then raise exception 'prihláste sa' using errcode = '42501'; end if;
  select * into v_w from wineries where id = p_winery for update;
  if not found then raise exception 'vinárstvo neexistuje' using errcode = '22023'; end if;

  -- Kto objednáva a s akou zľavou
  if p_org is not null then
    if not is_org_member(p_org) then raise exception 'nie ste členom tejto firmy' using errcode = '42501'; end if;
    select * into v_org from organizations where id = p_org;
    select * into v_link from customer_links where winery_id = v_w.id and org_id = p_org;
    if not found or v_link.status <> 'approved' then
      raise exception 'firma čaká na schválenie vinárstvom' using errcode = '42501';
    end if;
    v_rate := coalesce(v_link.discount_rate, v_w.company_discount);
  else
    select * into v_link from customer_links where winery_id = v_w.id and user_id = v_uid;
    if found and v_link.status = 'blocked' then raise exception 'prístup k vinárstvu je zablokovaný' using errcode = '42501'; end if;
    if (not found or v_link.status <> 'approved') and v_w.visibility <> 'public' then
      raise exception 'najprv sa pridajte k vinárstvu' using errcode = '42501';
    end if;
    v_rate := coalesce(v_link.discount_rate, 0);
  end if;

  -- Spôsob a termín
  begin
    v_type := (v_f ->> 'type')::fulfilment_type;
    v_date := nullif(v_f ->> 'date', '')::date;
  exception when others then
    raise exception 'neplatný spôsob alebo dátum doručenia' using errcode = '22023';
  end;
  if v_type is null then raise exception 'chýba spôsob doručenia' using errcode = '22023'; end if;
  if (p_org is not null and v_type = 'courier') or (p_org is null and v_type = 'delivery') then
    raise exception 'tento spôsob doručenia nie je pre % k dispozícii', case when p_org is null then 'súkromné osoby' else 'firmy' end using errcode = '22023';
  end if;

  if v_type = 'delivery' then
    if v_link.region_id is null then raise exception 'firma nemá priradený región rozvozu' using errcode = '22023'; end if;
    select * into v_reg from delivery_regions where id = v_link.region_id;
    if v_date is null or v_date <= v_today or (v_date = v_today + 1 and v_hour >= v_w.cutoff_hour) then
      raise exception 'termín rozvozu je po uzávierke' using errcode = '22023';
    end if;
    if not (extract(dow from v_date)::integer = any (v_reg.days)) then
      raise exception 'v tento deň do regiónu % nerozvážame', v_reg.name using errcode = '22023';
    end if;
    if not (v_reg.windows ? coalesce(v_f ->> 'window', '')) then
      raise exception 'neplatné časové okno rozvozu' using errcode = '22023';
    end if;
    v_fulfil := jsonb_build_object('type', v_type, 'date', v_date, 'window', v_f ->> 'window', 'address', v_org.address, 'city', v_org.city);
  elsif v_type = 'pickup' then
    if v_date is null or v_date < v_today
       or not exists (select 1 from pickup_hours where winery_id = v_w.id and weekday = extract(dow from v_date)::integer) then
      raise exception 'v tento deň je vinárstvo zatvorené' using errcode = '22023';
    end if;
    v_fulfil := jsonb_build_object('type', v_type, 'date', v_date, 'window', v_f ->> 'window');
  else
    if coalesce(btrim(v_f ->> 'address'), '') = '' or coalesce(btrim(v_f ->> 'city'), '') = '' then
      raise exception 'zadajte adresu doručenia' using errcode = '22023';
    end if;
    v_fulfil := jsonb_build_object('type', v_type, 'address', btrim(v_f ->> 'address'), 'city', btrim(v_f ->> 'city'));
  end if;
  v_fulfil := jsonb_strip_nulls(v_fulfil || jsonb_build_object('phone', v_f ->> 'phone', 'note', v_f ->> 'note'));

  -- Položky (v poradí id, aby sa súbežné objednávky nezablokovali navzájom)
  if p_items is null or jsonb_typeof(p_items) <> 'object' or p_items = '{}'::jsonb then
    raise exception 'objednávka je prázdna' using errcode = '22023';
  end if;
  for v_key, v_val in select key, value from jsonb_each(p_items) order by key loop
    begin
      v_wine_id := v_key::uuid;
      v_qty := (v_val #>> '{}')::integer;
    exception when others then
      raise exception 'neplatná položka objednávky' using errcode = '22023';
    end;
    if v_qty is null or v_qty < 1 or v_qty > 600 then raise exception 'neplatný počet fliaš' using errcode = '22023'; end if;
    select * into v_wine from wines where id = v_wine_id and winery_id = v_w.id for update;
    if not found or not v_wine.available then
      raise exception 'víno % nie je dostupné', coalesce(v_wine.name, '') using errcode = '22023';
    end if;
    if v_wine.stock is not null and v_wine.stock < v_qty then
      raise exception 'na sklade je len % fl. vína %', v_wine.stock, v_wine.name using errcode = 'P0001';
    end if;
    v_lines := v_lines || jsonb_build_object('id', v_wine.id, 'slug', v_wine.slug, 'name', v_wine.name, 'qty', v_qty, 'unit', v_wine.price);
    v_subtotal := v_subtotal + v_wine.price * v_qty;
    v_bottles := v_bottles + v_qty;
  end loop;

  -- Súčty (rovnako ako orders.js: zľava na celú objednávku, doprava zo sumy po zľave, DPH 23 % v cene)
  v_discount := round(v_subtotal * v_rate);
  v_goods := v_subtotal - v_discount;
  if v_type = 'courier' then
    v_shipping := case when v_goods = 0 or v_goods >= v_w.free_from then 0 else v_w.shipping end;
  end if;
  v_gross := v_goods + v_shipping;
  v_net := round(v_gross * 100.0 / 123);

  update wineries set order_seq = order_seq + 1 where id = v_w.id returning order_seq into v_seq;
  select * into v_prof from profiles where user_id = v_uid;
  insert into orders (winery_id, number, placed_by, org_id, status, fulfilment_type, fulfilment, customer, lines, totals)
  values (
    v_w.id, v_w.order_prefix || '-' || lpad(v_seq::text, 5, '0'), v_uid, p_org, 'new', v_type, v_fulfil,
    jsonb_strip_nulls(jsonb_build_object(
      'type', case when p_org is null then 'person' else 'company' end,
      'name', nullif(v_prof.name, ''), 'email', (select email from auth.users where id = v_uid),
      'phone', coalesce(nullif(v_prof.phone, ''), v_f ->> 'phone'),
      'companyName', v_org.name, 'ico', v_org.ico)),
    v_lines,
    jsonb_build_object('bottles', v_bottles, 'subtotal', v_subtotal, 'discountRate', v_rate, 'discount', v_discount,
      'shipping', v_shipping, 'gross', v_gross, 'net', v_net, 'vat', v_gross - v_net))
  returning * into v_o;

  for v_line in select value from jsonb_array_elements(v_lines) loop
    update wines set stock = stock - (v_line ->> 'qty')::integer
    where id = (v_line ->> 'id')::uuid and stock is not null
    returning stock into v_stock;
    if found then
      insert into stock_moves (winery_id, wine_id, kind, delta, stock_after, note, order_id, by)
      values (v_w.id, (v_line ->> 'id')::uuid, 'order', -(v_line ->> 'qty')::integer, v_stock, v_o.number, v_o.id, v_uid);
    end if;
  end loop;
  insert into order_events (order_id, status, by) values (v_o.id, 'new', v_uid);
  return v_o;
end $$;

-- Príprava a stavy ----------------------------------------------------------------
create function public._staff_order(p_order uuid) returns orders
language plpgsql security definer set search_path = public as $$
declare v_o orders%rowtype;
begin
  select * into v_o from orders where id = p_order for update;
  if not found or not is_winery_admin(v_o.winery_id) then
    raise exception 'objednávku spravuje len Winery Staff' using errcode = '42501';
  end if;
  return v_o;
end $$;

create function public.toggle_picked(p_order uuid, p_line text) returns orders
language plpgsql security definer set search_path = public as $$
declare v_o orders%rowtype;
begin
  v_o := _staff_order(p_order);
  if v_o.status not in ('new', 'preparing') then raise exception 'objednávka už je pripravená' using errcode = '22023'; end if;
  if not exists (select 1 from jsonb_array_elements(v_o.lines) l where l ->> 'id' = p_line) then
    raise exception 'položka nie je v objednávke' using errcode = '22023';
  end if;
  v_o.picked := case when v_o.picked ? p_line then v_o.picked - p_line else v_o.picked || jsonb_build_object(p_line, true) end;
  if v_o.status = 'new' and v_o.picked <> '{}'::jsonb then
    v_o.status := 'preparing';
    insert into order_events (order_id, status, by) values (v_o.id, 'preparing', auth.uid());
  end if;
  update orders set picked = v_o.picked, status = v_o.status where id = v_o.id returning * into v_o;
  return v_o;
end $$;

create function public.advance_order(p_order uuid) returns orders
language plpgsql security definer set search_path = public as $$
declare
  v_o orders%rowtype;
  v_next order_status;
begin
  v_o := _staff_order(p_order);
  case v_o.status
    when 'new', 'preparing' then
      if exists (select 1 from jsonb_array_elements(v_o.lines) l where not (v_o.picked ? (l ->> 'id'))) then
        raise exception 'najprv odklikajte všetky položky' using errcode = '22023';
      end if;
      v_next := 'ready';
    when 'ready' then v_next := case when v_o.fulfilment_type = 'pickup' then 'done' else 'shipped' end;
    when 'shipped' then v_next := 'done';
    else raise exception 'objednávka je už uzavretá' using errcode = '22023';
  end case;
  update orders set status = v_next where id = v_o.id returning * into v_o;
  insert into order_events (order_id, status, by) values (v_o.id, v_next, auth.uid());
  return v_o;
end $$;

-- Zrušenie: staff do „pripravená“ vrátane, zákazník len novú. Vráti presne to, čo objednávka zo skladu zobrala.
create function public.cancel_order(p_order uuid, p_reason text default '') returns orders
language plpgsql security definer set search_path = public as $$
declare
  v_o orders%rowtype;
  v_m record;
  v_stock integer;
begin
  select * into v_o from orders where id = p_order for update;
  if not found then raise exception 'objednávka neexistuje' using errcode = '42501'; end if;
  if is_winery_admin(v_o.winery_id) then
    if v_o.status not in ('new', 'preparing', 'ready') then
      raise exception 'odoslanú alebo uzavretú objednávku už nejde zrušiť' using errcode = '22023';
    end if;
  elsif v_o.placed_by = auth.uid() or is_org_member(v_o.org_id) then
    if v_o.status <> 'new' then
      raise exception 'objednávku už vinárstvo pripravuje, zavolajte prosím' using errcode = '42501';
    end if;
  else
    raise exception 'objednávka nie je vaša' using errcode = '42501';
  end if;

  for v_m in select wine_id, -sum(delta)::integer as qty from stock_moves where order_id = v_o.id and kind = 'order' group by wine_id order by wine_id loop
    update wines set stock = stock + v_m.qty where id = v_m.wine_id and stock is not null returning stock into v_stock;
    if found then
      insert into stock_moves (winery_id, wine_id, kind, delta, stock_after, note, order_id, by)
      values (v_o.winery_id, v_m.wine_id, 'cancel', v_m.qty, v_stock, v_o.number, v_o.id, auth.uid());
    end if;
  end loop;
  update orders set status = 'cancelled', cancel_reason = nullif(btrim(coalesce(p_reason, '')), '') where id = v_o.id returning * into v_o;
  insert into order_events (order_id, status, note, by) values (v_o.id, 'cancelled', coalesce(p_reason, ''), auth.uid());
  return v_o;
end $$;

-- Pridanie k vinárstvu ------------------------------------------------------------
create function public.join_winery(p_slug text, p_code text default null, p_org uuid default null) returns customer_links
language plpgsql security definer set search_path = public as $$
declare
  v_w wineries%rowtype;
  v_l customer_links%rowtype;
begin
  if auth.uid() is null then raise exception 'prihláste sa' using errcode = '42501'; end if;
  select * into v_w from wineries where slug = p_slug;
  if not found then raise exception 'vinárstvo neexistuje' using errcode = '22023'; end if;
  if p_org is not null and not is_org_member(p_org) then raise exception 'nie ste členom tejto firmy' using errcode = '42501'; end if;

  if p_org is null then select * into v_l from customer_links where winery_id = v_w.id and user_id = auth.uid();
  else select * into v_l from customer_links where winery_id = v_w.id and org_id = p_org; end if;
  if found then
    if v_l.status = 'blocked' then raise exception 'prístup k vinárstvu je zablokovaný' using errcode = '42501'; end if;
    return v_l;
  end if;

  if v_w.visibility = 'invite' then raise exception 'do vinárstva sa dá pridať len na pozvánku' using errcode = '42501'; end if;
  if v_w.visibility = 'code' and (p_code is null or upper(btrim(p_code)) <> upper(coalesce(v_w.join_code, ''))) then
    raise exception 'nesprávny kód vinárstva' using errcode = '22023';
  end if;
  insert into customer_links (winery_id, user_id, org_id, status)
  values (v_w.id, case when p_org is null then auth.uid() end, p_org, case when p_org is null then 'approved' else 'pending' end::link_status)
  returning * into v_l;
  return v_l;
end $$;

-- Pozvánky ----------------------------------------------------------------------
create function public._new_invitation(p_kind invite_kind, p_email text, p_winery uuid, p_org uuid, p_role text) returns text
language plpgsql security definer set search_path = public as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if coalesce(p_email, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and coalesce(p_email, '') !~ '^[^\s@]+@[^\s@]+$' then
    raise exception 'neplatný e-mail' using errcode = '22023';
  end if;
  insert into invitations (email, kind, winery_id, org_id, role, token_hash, created_by)
  values (lower(btrim(p_email)), p_kind, p_winery, p_org, coalesce(p_role, ''), encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), auth.uid());
  return v_token;
end $$;

create function public.create_invitation(p_kind invite_kind, p_email text, p_winery uuid default null, p_org uuid default null, p_role text default '')
returns text language plpgsql security definer set search_path = public as $$
begin
  if p_kind = 'winery_admin' then
    if not (is_winery_owner(p_winery) or is_platform_admin()) then raise exception 'pozývať Winery Staff môže len owner' using errcode = '42501'; end if;
    if coalesce(p_role, '') not in ('owner', 'staff') then p_role := 'staff'; end if;
  elsif p_kind = 'org_member' then
    if not is_org_owner(p_org) then raise exception 'pozývať do firmy môže len jej owner' using errcode = '42501'; end if;
    if coalesce(p_role, '') not in ('owner', 'member') then p_role := 'member'; end if;
  else
    if not is_winery_admin(p_winery) then raise exception 'zákazníkov pozýva Winery Staff' using errcode = '42501'; end if;
    p_role := '';
  end if;
  return _new_invitation(p_kind, p_email, p_winery, p_org, p_role);
end $$;

create function public.accept_invitation(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_inv invitations%rowtype;
  v_email text;
begin
  if auth.uid() is null then raise exception 'prihláste sa' using errcode = '42501'; end if;
  select * into v_inv from invitations where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') for update;
  if not found then raise exception 'neplatná pozvánka' using errcode = '22023'; end if;
  if v_inv.accepted_at is not null then raise exception 'pozvánka už bola použitá' using errcode = '22023'; end if;
  if v_inv.expires_at < now() then raise exception 'pozvánka vypršala' using errcode = '22023'; end if;
  select email into v_email from auth.users where id = auth.uid();
  if lower(coalesce(v_email, '')) <> lower(v_inv.email::text) then
    raise exception 'pozvánka je pre iný e-mail' using errcode = '42501';
  end if;

  if v_inv.kind = 'winery_admin' then
    insert into winery_members (winery_id, user_id, role) values (v_inv.winery_id, auth.uid(), v_inv.role::member_role)
    on conflict (winery_id, user_id) do update set role = excluded.role;
  elsif v_inv.kind = 'org_member' then
    insert into org_members (org_id, user_id, role) values (v_inv.org_id, auth.uid(), v_inv.role::org_role)
    on conflict (org_id, user_id) do nothing;
  else
    insert into customer_links (winery_id, user_id, status) values (v_inv.winery_id, auth.uid(), 'approved')
    on conflict (winery_id, user_id) where user_id is not null do update set status = 'approved';
  end if;
  update invitations set accepted_at = now() where id = v_inv.id;
  return jsonb_build_object('kind', v_inv.kind, 'winery_id', v_inv.winery_id, 'org_id', v_inv.org_id, 'role', v_inv.role);
end $$;

-- Nové vinárstvo zakladá platform admin; vráti token pozvánky pre ownera.
create function public.create_winery(p_slug text, p_name text, p_short_name text, p_prefix text, p_owner_email text) returns text
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_platform_admin() then raise exception 'vinárstvo zakladá len správca platformy' using errcode = '42501'; end if;
  insert into wineries (slug, name, short_name, order_prefix, visibility)
  values (lower(btrim(p_slug)), btrim(p_name), btrim(p_short_name), upper(btrim(p_prefix)), 'invite')
  returning id into v_id;
  return _new_invitation('winery_admin', p_owner_email, v_id, null, 'owner');
end $$;

-- Zmazanie účtu ------------------------------------------------------------------
create function public.delete_account() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_org record;
begin
  if v_uid is null then raise exception 'prihláste sa' using errcode = '42501'; end if;
  if exists (
    select 1 from winery_members m where m.user_id = v_uid and m.role = 'owner'
      and not exists (select 1 from winery_members x where x.winery_id = m.winery_id and x.role = 'owner' and x.user_id <> v_uid)
  ) then
    raise exception 'najprv odovzdajte vinárstvo inému ownerovi' using errcode = 'P0001';
  end if;
  -- Firma bez iného ownera: owner sa stane najstarší ďalší člen.
  for v_org in
    select m.org_id from org_members m where m.user_id = v_uid and m.role = 'owner'
      and not exists (select 1 from org_members x where x.org_id = m.org_id and x.role = 'owner' and x.user_id <> v_uid)
  loop
    update org_members set role = 'owner'
    where (org_id, user_id) = (select org_id, user_id from org_members where org_id = v_org.org_id and user_id <> v_uid order by created_at, user_id limit 1);
  end loop;
  -- Objednávky ostanú vinárstvu, bez osobných údajov.
  update orders set customer = jsonb_strip_nulls(jsonb_build_object(
      'type', customer ->> 'type', 'anonymized', true, 'companyName', customer ->> 'companyName', 'ico', customer ->> 'ico')),
    fulfilment = fulfilment - 'phone' - 'note' - case when fulfilment_type = 'courier' then 'address' else '' end
  where placed_by = v_uid;
  delete from auth.users where id = v_uid;
end $$;

-- Prehľad predaja (Winery Staff): po dňoch objednania, bez zrušených.
create function public.sales_daily(p_winery uuid, p_days integer default 30)
returns table (day date, orders integer, bottles integer, gross integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_winery_admin(p_winery) then raise exception 'prehľad vidí len Winery Staff' using errcode = '42501'; end if;
  return query
    with days as (
      select d::date as day
      from generate_series((now() at time zone 'Europe/Bratislava')::date - (greatest(p_days, 1) - 1),
                           (now() at time zone 'Europe/Bratislava')::date, interval '1 day') d
    )
    select days.day, count(o.id)::integer, coalesce(sum((o.totals ->> 'bottles')::integer), 0)::integer,
      coalesce(sum((o.totals ->> 'gross')::integer), 0)::integer
    from days
    left join orders o on o.winery_id = p_winery and o.status <> 'cancelled'
      and (o.created_at at time zone 'Europe/Bratislava')::date = days.day
    group by days.day order by days.day desc;
end $$;

-- Práva na funkcie ------------------------------------------------------------------
revoke execute on function _staff_order(uuid), _new_invitation(invite_kind, text, uuid, uuid, text) from public, anon, authenticated;
revoke execute on function place_order(uuid, jsonb, jsonb, uuid), toggle_picked(uuid, text), advance_order(uuid),
  cancel_order(uuid, text), join_winery(text, text, uuid), create_invitation(invite_kind, text, uuid, uuid, text),
  accept_invitation(text), create_winery(text, text, text, text, text), delete_account(), sales_daily(uuid, integer) from public, anon;
grant execute on function place_order(uuid, jsonb, jsonb, uuid), toggle_picked(uuid, text), advance_order(uuid),
  cancel_order(uuid, text), join_winery(text, text, uuid), create_invitation(invite_kind, text, uuid, uuid, text),
  accept_invitation(text), create_winery(text, text, text, text, text), delete_account(), sales_daily(uuid, integer) to authenticated;

-- Živé zmeny pre appku (RLS platí aj pre Realtime).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table orders, order_events, customer_links;
  end if;
end $$;
