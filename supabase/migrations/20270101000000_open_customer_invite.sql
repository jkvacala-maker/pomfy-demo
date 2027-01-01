-- Pozvánka pre zákazníka aj bez e-mailu (posiela sa cez WhatsApp / SMS / Bluetooth):
-- jednorazový odkaz, prijme ho prvý prihlásený, kto ho otvorí. Pozvánky do tímu a do firmy ostávajú viazané na e-mail.
alter table invitations alter column email drop not null;

create or replace function public._new_invitation(p_kind invite_kind, p_email text, p_winery uuid, p_org uuid, p_role text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if v_email is null and p_kind <> 'customer' then
    raise exception 'zadajte e-mail' using errcode = '22023';
  end if;
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+$' then
    raise exception 'neplatný e-mail' using errcode = '22023';
  end if;
  insert into invitations (email, kind, winery_id, org_id, role, token_hash, created_by)
  values (v_email, p_kind, p_winery, p_org, coalesce(p_role, ''), encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), auth.uid());
  return v_token;
end $$;
revoke execute on function _new_invitation(invite_kind, text, uuid, uuid, text) from public, anon, authenticated;

create or replace function public.accept_invitation(p_token text) returns jsonb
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
  if v_inv.email is not null then
    select email into v_email from auth.users where id = auth.uid();
    if lower(coalesce(v_email, '')) <> lower(v_inv.email::text) then
      raise exception 'pozvánka je pre iný e-mail' using errcode = '42501';
    end if;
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
