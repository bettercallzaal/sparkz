-- Remove only the dormant duplicate Hearth. Refuse to delete it if any Hearth
-- data still points at it, so the existing ON DELETE actions cannot discard or
-- detach another record.
do $$
declare
  v_zoostr2_id uuid;
begin
  select id
    into v_zoostr2_id
    from hearths
   where slug = 'zoostr-2'
   for update;

  if not found then
    return;
  end if;

  if exists (select 1 from hearth_backers where hearth_id = v_zoostr2_id)
     or exists (select 1 from signals where hearth_id = v_zoostr2_id)
     or exists (select 1 from signal_drafts where hearth_id = v_zoostr2_id)
     or exists (select 1 from meme_receipts where hearth_id = v_zoostr2_id)
     or exists (select 1 from hearth_spokes where hearth_id = v_zoostr2_id)
     or exists (select 1 from team_signups where hearth_id = v_zoostr2_id)
     or exists (select 1 from sparks where hearth_id = v_zoostr2_id)
     or exists (select 1 from content_reports where hearth_id = v_zoostr2_id)
     or exists (select 1 from hearth_bounties where hearth_id = v_zoostr2_id)
     or exists (select 1 from contribution_records where hearth_id = v_zoostr2_id)
     or exists (select 1 from hearth_proposals where hearth_id = v_zoostr2_id)
     or exists (select 1 from hearths where parent_hearth_id = v_zoostr2_id) then
    raise exception 'Refusing to remove zoostr-2: dependent Hearth data exists';
  end if;

  delete from hearths where id = v_zoostr2_id and slug = 'zoostr-2';
end;
$$;
