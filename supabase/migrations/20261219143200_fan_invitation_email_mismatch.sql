create or replace function public.get_fan_invitation(token_value uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  select jsonb_build_object('name',f.name,'email',f.email,'player_name',p.player_name,'permissions',f.permissions,'expires_at',f.expires_at,'club_id',c.id,'club_name',c.name,'club_logo_url',c.logo_url,'theme_accent',c.theme_accent,'theme_button_style',c.theme_button_style)
  into result from public.fan_connections f join public.players p on p.id=f.player_id join public.clubs c on c.id=f.club_id
  where auth.uid() is not null and f.invite_token=token_value and f.relationship_type='fan'
    and f.email=lower(coalesce(auth.jwt()->>'email',''))
    and ((f.status='pending' and f.expires_at>now()) or (f.status='active' and f.auth_user_id=auth.uid()))
    and app_private.fan_scope_active(f.parent_link_id,f.player_id,f.club_id,f.invited_by);
  if result is null then
    -- Explain only a current, scoped Fan link. Never disclose the invited address or player.
    if auth.uid() is not null and exists (
      select 1 from public.fan_connections f
      where f.invite_token=token_value and f.relationship_type='fan' and f.status='pending'
        and f.expires_at>now() and f.email<>lower(coalesce(auth.jwt()->>'email',''))
        and app_private.fan_scope_active(f.parent_link_id,f.player_id,f.club_id,f.invited_by)
    ) then
      raise exception using errcode='42501',message='This Fan invitation is for a different email address. Sign in with the invited address. If it was mistyped, ask the parent to cancel this invitation and create a new one with the correct address.';
    end if;
    if auth.uid() is not null and exists (
      select 1 from public.fan_connections f
      where f.invite_token=token_value and f.relationship_type='fan' and f.status='pending'
        and f.expires_at<=now() and f.email=lower(coalesce(auth.jwt()->>'email',''))
        and app_private.fan_scope_active(f.parent_link_id,f.player_id,f.club_id,f.invited_by)
    ) then
      raise exception using errcode='42501',message='This Fan invitation has expired. Ask the parent for a new link.';
    end if;
    raise exception using errcode='42501',message='This invitation is not available. Check that you opened the latest link or ask the parent for a new one.';
  end if;
  return result;
end; $$;
revoke all on function public.get_fan_invitation(uuid) from public,anon;
grant execute on function public.get_fan_invitation(uuid) to authenticated;
