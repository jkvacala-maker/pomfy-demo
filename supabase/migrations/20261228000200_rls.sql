-- Práva (RLS): každý vidí len svoje vinárstvo / svoju firmu / svoje objednávky.
-- Zápisy, pri ktorých ide o peniaze, sklad alebo práva, idú len cez funkcie (security definer).

-- Pomocné funkcie ------------------------------------------------------------
create function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = auth.uid())
$$;

create function public.is_winery_admin(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from winery_members where winery_id = w and user_id = auth.uid())
$$;

create function public.is_winery_owner(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from winery_members where winery_id = w and user_id = auth.uid() and role = 'owner')
$$;

create function public.is_org_member(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select o is not null and exists (select 1 from org_members where org_id = o and user_id = auth.uid())
$$;

create function public.is_org_owner(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from org_members where org_id = o and user_id = auth.uid() and role = 'owner')
$$;

-- Schválený vzťah používateľa alebo niektorej jeho firmy k vinárstvu.
create function public.has_link(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from customer_links l
    where l.winery_id = w and l.status = 'approved'
      and (l.user_id = auth.uid() or l.org_id in (select org_id from org_members where user_id = auth.uid()))
  )
$$;

-- Kto vidí vinárstvo a jeho katalóg: verejné, alebo má vzťah (aj čakajúci), alebo je staff.
create function public.can_view_winery(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from wineries where id = w and visibility = 'public')
    or exists (
      select 1 from customer_links l
      where l.winery_id = w and l.status <> 'blocked'
        and (l.user_id = auth.uid() or l.org_id in (select org_id from org_members where user_id = auth.uid()))
    )
    or is_winery_admin(w) or is_platform_admin()
$$;

-- Zapnúť RLS všade --------------------------------------------------------------
alter table wineries enable row level security;
alter table winery_members enable row level security;
alter table wines enable row level security;
alter table stock_moves enable row level security;
alter table delivery_regions enable row level security;
alter table pickup_hours enable row level security;
alter table organizations enable row level security;
alter table org_members enable row level security;
alter table customer_links enable row level security;
alter table orders enable row level security;
alter table order_events enable row level security;
alter table invitations enable row level security;
alter table platform_admins enable row level security;

-- Granty: najprv všetko zobrať, potom povoliť presne to, čo treba.
revoke all on all tables in schema public from anon, authenticated;

-- Vinárstvo: join_code nevidí nikto z klientov (staff ho číta cez winery_join_code).
grant select (id, slug, name, short_name, about, address, city, phone, email, logo_path, color_main, color_accent,
  visibility, company_discount, shipping, free_from, cutoff_hour, order_prefix, created_at) on wineries to anon, authenticated;
grant update (name, short_name, about, address, city, phone, email, logo_path, color_main, color_accent,
  visibility, join_code, company_discount, shipping, free_from, cutoff_hour, order_prefix) on wineries to authenticated;
grant insert, delete on wineries to authenticated;
create policy wineries_select on wineries for select using (can_view_winery(id));
create policy wineries_update on wineries for update using (is_winery_admin(id)) with check (is_winery_admin(id));
create policy wineries_insert on wineries for insert with check (is_platform_admin());
create policy wineries_delete on wineries for delete using (is_platform_admin());

create function public.winery_join_code(w uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_winery_admin(w) then raise exception 'not winery staff' using errcode = '42501'; end if;
  return (select join_code from wineries where id = w);
end $$;

-- Winery Staff
grant select, insert, update, delete on winery_members to authenticated;
create policy members_select on winery_members for select using (is_winery_admin(winery_id) or is_platform_admin());
create policy members_insert on winery_members for insert with check (is_winery_owner(winery_id) or is_platform_admin());
create policy members_update on winery_members for update using (is_winery_owner(winery_id) or is_platform_admin());
create policy members_delete on winery_members for delete using (is_winery_owner(winery_id) or is_platform_admin());

create function public.keep_last_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
     and exists (select 1 from wineries where id = old.winery_id)
     and exists (select 1 from auth.users where id = old.user_id)
     and not exists (select 1 from winery_members where winery_id = old.winery_id and role = 'owner' and user_id <> old.user_id) then
    raise exception 'vinárstvo musí mať aspoň jedného ownera';
  end if;
  return coalesce(new, old);
end $$;
create trigger keep_last_owner before delete or update of role on winery_members
  for each row execute function keep_last_owner();

-- Katalóg: vína (bez stavu skladu), regióny, odber.
grant select (id, winery_id, slug, name, category, price, regular_price, image, permalink, summary, description,
  in_stock, active, sort, taste, available, created_at) on wines to anon, authenticated;
grant insert (winery_id, slug, name, category, price, regular_price, image, permalink, summary, description, in_stock, active, sort, taste, low_stock),
  update (slug, name, category, price, regular_price, image, permalink, summary, description, in_stock, active, sort, taste, low_stock),
  delete on wines to authenticated;
create policy wines_select on wines for select using (can_view_winery(winery_id));
create policy wines_insert on wines for insert with check (is_winery_admin(winery_id));
create policy wines_update on wines for update using (is_winery_admin(winery_id)) with check (is_winery_admin(winery_id));
create policy wines_delete on wines for delete using (is_winery_admin(winery_id));

grant select on delivery_regions, pickup_hours to anon, authenticated;
grant insert, update, delete on delivery_regions, pickup_hours to authenticated;
create policy regions_select on delivery_regions for select using (can_view_winery(winery_id));
create policy regions_write on delivery_regions for all using (is_winery_admin(winery_id)) with check (is_winery_admin(winery_id));
create policy pickup_select on pickup_hours for select using (can_view_winery(winery_id));
create policy pickup_write on pickup_hours for all using (is_winery_admin(winery_id)) with check (is_winery_admin(winery_id));

-- Sklad: čítanie len staff, zápis len cez record_stock (príjem / inventúra / korekcia).
grant select on stock_moves to authenticated;
create policy stock_moves_select on stock_moves for select using (is_winery_admin(winery_id));

create function public.record_stock(p_wine uuid, p_kind stock_kind, p_qty integer, p_note text default '')
returns integer language plpgsql security definer set search_path = public as $$
declare
  w wines%rowtype;
  cur integer;
  next_stock integer;
begin
  select * into w from wines where id = p_wine for update;
  if not found or not is_winery_admin(w.winery_id) then
    raise exception 'not winery staff' using errcode = '42501';
  end if;
  if p_kind not in ('receipt', 'count', 'adjust') then
    raise exception 'pohyb % sa zapisuje len pri objednávke', p_kind using errcode = '22023';
  end if;
  if p_qty is null or (p_kind = 'receipt' and p_qty <= 0) or (p_kind = 'count' and p_qty < 0) then
    raise exception 'neplatné množstvo' using errcode = '22023';
  end if;
  cur := coalesce(w.stock, 0);
  next_stock := case p_kind when 'count' then p_qty else cur + p_qty end;
  if next_stock < 0 then
    raise exception 'sklad nemôže ísť do mínusu (stav %, zmena %)', cur, p_qty using errcode = '22003';
  end if;
  update wines set stock = next_stock where id = p_wine;
  insert into stock_moves (winery_id, wine_id, kind, delta, stock_after, note, by)
  values (w.winery_id, p_wine, p_kind, next_stock - cur, next_stock, coalesce(p_note, ''), auth.uid());
  return next_stock;
end $$;

-- Prestať sledovať sklad vína (späť na prepínač na sklade / vypredané).
create function public.untrack_stock(p_wine uuid) returns void
language plpgsql security definer set search_path = public as $$
declare w_id uuid;
begin
  select winery_id into w_id from wines where id = p_wine;
  if w_id is null or not is_winery_admin(w_id) then raise exception 'not winery staff' using errcode = '42501'; end if;
  update wines set stock = null where id = p_wine;
end $$;

create function public.stock_overview(p_winery uuid)
returns table (id uuid, slug text, name text, stock integer, low_stock integer, available boolean, last_move timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_winery_admin(p_winery) then raise exception 'not winery staff' using errcode = '42501'; end if;
  return query
    select v.id, v.slug, v.name, v.stock, v.low_stock, v.available,
      (select max(m.at) from stock_moves m where m.wine_id = v.id)
    from wines v where v.winery_id = p_winery order by v.sort, v.name;
end $$;

-- Firmy
grant select, insert on organizations to authenticated;
grant update (name, dic, address, city) on organizations to authenticated;
create policy orgs_select on organizations for select using (
  is_org_member(id) or is_platform_admin()
  or exists (select 1 from customer_links l where l.org_id = organizations.id and is_winery_admin(l.winery_id))
);
create policy orgs_insert on organizations for insert to authenticated with check (true);
create policy orgs_update on organizations for update using (is_org_owner(id)) with check (is_org_owner(id));

create function public.org_founder_is_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    insert into org_members (org_id, user_id, role) values (new.id, auth.uid(), 'owner') on conflict do nothing;
  end if;
  return new;
end $$;
create trigger org_founder_is_owner after insert on organizations for each row execute function org_founder_is_owner();

grant select, insert, update, delete on org_members to authenticated;
create policy org_members_select on org_members for select using (is_org_member(org_id));
create policy org_members_write on org_members for all using (is_org_owner(org_id)) with check (is_org_owner(org_id));

-- Odberatelia: zákazník vidí svoje vzťahy, staff ich schvaľuje a nastavuje zľavu a región.
grant select on customer_links to authenticated;
grant update (status, discount_rate, region_id) on customer_links to authenticated;
create policy links_select on customer_links for select using (
  user_id = auth.uid() or is_org_member(org_id) or is_winery_admin(winery_id)
);
create policy links_update on customer_links for update using (is_winery_admin(winery_id)) with check (is_winery_admin(winery_id));

-- Objednávky: len čítanie; vznikajú a menia sa cez funkcie (plán 1b).
grant select on orders, order_events to authenticated;
create policy orders_select on orders for select using (
  is_winery_admin(winery_id) or placed_by = auth.uid() or is_org_member(org_id)
);
create policy events_select on order_events for select using (
  exists (select 1 from orders o where o.id = order_id)
);

-- invitations, platform_admins: žiadny priamy prístup z klienta (RLS bez policies, bez grantov).

-- Funkcie: anon smie len čítacie pomocníky; zápisové len prihlásený.
revoke execute on function record_stock(uuid, stock_kind, integer, text), untrack_stock(uuid), stock_overview(uuid), winery_join_code(uuid) from public, anon;
grant execute on function record_stock(uuid, stock_kind, integer, text), untrack_stock(uuid), stock_overview(uuid), winery_join_code(uuid) to authenticated;
