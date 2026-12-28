-- Čítacie prehľady pre appku: odberatelia a tím vinárstva (len Winery Staff), moje prístupy.

create function public.winery_customers(p_winery uuid)
returns table (link_id uuid, kind text, user_id uuid, org_id uuid, name text, email text, ico text, city text,
  status link_status, discount_rate numeric, region_id uuid, orders integer, bottles integer, gross integer, last_order timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_winery_admin(p_winery) then raise exception 'odberateľov vidí len Winery Staff' using errcode = '42501'; end if;
  return query
    select l.id, case when l.org_id is null then 'person' else 'company' end,
      l.user_id, l.org_id,
      coalesce(g.name, nullif(p.name, ''), u.email::text, ''), coalesce(u.email::text, ''), coalesce(g.ico, ''), coalesce(g.city, ''),
      l.status, l.discount_rate, l.region_id,
      coalesce(s.orders, 0)::integer, coalesce(s.bottles, 0)::integer, coalesce(s.gross, 0)::integer, s.last_order, l.created_at
    from customer_links l
    left join organizations g on g.id = l.org_id
    left join auth.users u on u.id = l.user_id
    left join profiles p on p.user_id = l.user_id
    left join lateral (
      select count(*) as orders, sum((o.totals ->> 'bottles')::integer) as bottles, sum((o.totals ->> 'gross')::integer) as gross, max(o.created_at) as last_order
      from orders o
      where o.winery_id = l.winery_id and o.status <> 'cancelled'
        and (case when l.org_id is null then o.placed_by = l.user_id and o.org_id is null else o.org_id = l.org_id end)
    ) s on true
    where l.winery_id = p_winery
    order by (l.status = 'pending') desc, coalesce(s.gross, 0) desc, l.created_at;
end $$;

create function public.winery_team(p_winery uuid)
returns table (user_id uuid, email text, name text, role member_role, is_me boolean, since timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_winery_admin(p_winery) then raise exception 'tím vidí len Winery Staff' using errcode = '42501'; end if;
  return query
    select m.user_id, coalesce(u.email::text, ''), coalesce(p.name, ''), m.role, m.user_id = auth.uid(), m.created_at
    from winery_members m
    left join auth.users u on u.id = m.user_id
    left join profiles p on p.user_id = m.user_id
    where m.winery_id = p_winery
    order by m.role, u.email;
end $$;

create function public.my_access()
returns table (winery_id uuid, slug text, name text, role member_role)
language sql stable security definer set search_path = public as $$
  select w.id, w.slug, w.name, m.role from winery_members m join wineries w on w.id = m.winery_id
  where m.user_id = auth.uid() order by w.name
$$;

revoke execute on function winery_customers(uuid), winery_team(uuid), my_access() from public, anon;
grant execute on function winery_customers(uuid), winery_team(uuid), my_access(), is_platform_admin() to authenticated;
