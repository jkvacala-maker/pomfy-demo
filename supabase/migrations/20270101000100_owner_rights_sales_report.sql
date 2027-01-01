-- Rozdelenie práv v tíme vinárstva: nastavenia, ceny vín a zľavy odberateľov mení len owner.
-- Staff (skladník) ďalej vybavuje objednávky, sklad, schvaľuje odberateľov a priraďuje im región rozvozu.
-- Prehľad predaja za ľubovoľné obdobie s rozdelením na osoby a firmy.

create function public.is_winery_owner_or_platform(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_winery_owner(w) or is_platform_admin()
$$;
revoke execute on function is_winery_owner_or_platform(uuid) from public, anon;
grant execute on function is_winery_owner_or_platform(uuid) to authenticated;

-- Vinárstvo, otváracie hodiny a regióny rozvozu (nastavenia).
drop policy wineries_update on wineries;
create policy wineries_update on wineries for update using (is_winery_owner_or_platform(id)) with check (is_winery_owner_or_platform(id));
drop policy regions_write on delivery_regions;
create policy regions_write on delivery_regions for all using (is_winery_owner_or_platform(winery_id)) with check (is_winery_owner_or_platform(winery_id));
drop policy pickup_write on pickup_hours;
create policy pickup_write on pickup_hours for all using (is_winery_owner_or_platform(winery_id)) with check (is_winery_owner_or_platform(winery_id));

-- Vína: pridať a zmazať môže owner. Staff smie pri víne meniť len „na sklade / vypredané“ a hranicu upozornenia.
drop policy wines_insert on wines;
create policy wines_insert on wines for insert with check (is_winery_owner_or_platform(winery_id));
drop policy wines_delete on wines;
create policy wines_delete on wines for delete using (is_winery_owner_or_platform(winery_id));

create function public.wines_owner_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Pohyby skladu z funkcií (objednávka, príjem, inventúra) menia len stock, tie sem nepatria.
  if auth.uid() is null or is_winery_owner_or_platform(old.winery_id) then return new; end if;
  if (new.slug, new.name, new.category, new.price, new.regular_price, new.image, new.permalink, new.summary,
      new.description, new.active, new.sort, new.taste)
     is distinct from
     (old.slug, old.name, old.category, old.price, old.regular_price, old.image, old.permalink, old.summary,
      old.description, old.active, old.sort, old.taste) then
    raise exception 'ceny a údaje vín mení len owner vinárstva' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger wines_owner_fields before update on wines for each row execute function wines_owner_fields();

-- Zľava odberateľa: len owner. Schválenie, blokovanie a región môže aj staff.
create function public.links_owner_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or is_winery_owner_or_platform(old.winery_id) then return new; end if;
  if new.discount_rate is distinct from old.discount_rate then
    raise exception 'zľavy odberateľov mení len owner vinárstva' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger links_owner_fields before update on customer_links for each row execute function links_owner_fields();

-- Prehľad predaja ----------------------------------------------------------------------------------------
-- Dni (objednávky, fľaše, tržba; osoby = bez firmy, firmy = objednávka za firmu) a predaj vín po mesiacoch.
-- Tržba vína = počet × cena × (1 − zľava odberateľa), bez dopravy. Zrušené objednávky sa nerátajú.
create function public.sales_report(p_winery uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_days jsonb;
  v_wines jsonb;
begin
  if not (is_winery_admin(p_winery) or is_platform_admin()) then raise exception 'prehľad vidí len Winery Staff' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'neplatné obdobie' using errcode = '22023'; end if;
  if p_to - p_from > 400 then raise exception 'obdobie môže mať najviac 400 dní' using errcode = '22023'; end if;

  with src as (
    select o.*, (o.created_at at time zone 'Europe/Bratislava')::date as day, case when o.org_id is null then 'p' else 'c' end as seg
    from orders o
    where o.winery_id = p_winery and o.status <> 'cancelled'
      and (o.created_at at time zone 'Europe/Bratislava')::date between p_from and p_to
  ), days as (
    select d::date as day from generate_series(p_from, p_to, interval '1 day') d
  )
  select coalesce(jsonb_agg(to_jsonb(x) order by x.day), '[]'::jsonb)
  into v_days
  from (
    select days.day,
      count(src.id)::integer as orders, coalesce(sum((src.totals ->> 'bottles')::integer), 0)::integer as bottles,
      coalesce(sum((src.totals ->> 'gross')::integer), 0)::integer as gross,
      (count(src.id) filter (where src.seg = 'p'))::integer as p_orders,
      coalesce(sum((src.totals ->> 'gross')::integer) filter (where src.seg = 'p'), 0)::integer as p_gross,
      (count(src.id) filter (where src.seg = 'c'))::integer as c_orders,
      coalesce(sum((src.totals ->> 'gross')::integer) filter (where src.seg = 'c'), 0)::integer as c_gross
    from days left join src on src.day = days.day
    group by days.day
  ) x;

  with src as (
    select o.*, (o.created_at at time zone 'Europe/Bratislava')::date as day, case when o.org_id is null then 'p' else 'c' end as seg
    from orders o
    where o.winery_id = p_winery and o.status <> 'cancelled'
      and (o.created_at at time zone 'Europe/Bratislava')::date between p_from and p_to
  ), l as (
    select to_char(src.day, 'YYYY-MM') as month, src.seg, line ->> 'id' as wine_id, line ->> 'name' as name,
      (line ->> 'qty')::integer as qty,
      round((line ->> 'qty')::integer * (line ->> 'unit')::integer * (1 - coalesce((src.totals ->> 'discountRate')::numeric, 0)))::integer as revenue
    from src, jsonb_array_elements(src.lines) line
  )
  select coalesce(jsonb_agg(jsonb_build_object('month', month, 'seg', seg, 'wine', wine_id, 'name', name, 'bottles', bottles, 'revenue', revenue)
    order by month, bottles desc), '[]'::jsonb)
  into v_wines
  from (select month, seg, wine_id, max(name) as name, sum(qty)::integer as bottles, sum(revenue)::integer as revenue
        from l group by month, seg, wine_id) x;

  return jsonb_build_object('from', p_from, 'to', p_to, 'days', v_days, 'wines', v_wines);
end $$;
revoke execute on function sales_report(uuid, date, date) from public, anon;
grant execute on function sales_report(uuid, date, date) to authenticated;
