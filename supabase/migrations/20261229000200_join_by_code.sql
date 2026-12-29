-- Pridanie k vinárstvu len kódom (bez adresy vinárstva): kód musí byť medzi vinárstvami jedinečný.
create unique index wineries_join_code_key on wineries (upper(btrim(join_code)))
  where join_code is not null and btrim(join_code) <> '';

create function public.join_by_code(p_code text, p_org uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_slug text;
  v_l customer_links%rowtype;
begin
  if auth.uid() is null then raise exception 'prihláste sa' using errcode = '42501'; end if;
  select slug into v_slug from wineries
  where join_code is not null and btrim(join_code) <> '' and upper(btrim(join_code)) = upper(btrim(coalesce(p_code, '')));
  if v_slug is null then raise exception 'nesprávny kód vinárstva' using errcode = '22023'; end if;
  v_l := join_winery(v_slug, p_code, p_org);
  return jsonb_build_object('slug', v_slug, 'status', v_l.status);
end $$;
revoke execute on function join_by_code(text, uuid) from public, anon;
grant execute on function join_by_code(text, uuid) to authenticated;
