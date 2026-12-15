-- Keep one copy of each full save snapshot in gpr_items. The journal
-- retains the snapshot's metadata and full audit data for ordinary edits.
create or replace function public.gpr_items_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  previous_data jsonb := case when tg_op <> 'INSERT' then old.data end;
  current_data jsonb := case when tg_op <> 'DELETE' then new.data end;
  item_kind text := coalesce(new.kind, old.kind);
  item_key text := coalesce(new.id, old.id);
begin
  if item_kind = 'meta' and item_key in ('baseline-current','baseline') then
    previous_data := previous_data - 'state' - 'items' - 'links';
    current_data := current_data - 'state' - 'items' - 'links';
  elsif tg_op = 'INSERT'
    and item_kind = 'meta'
    and item_key ~ '^state-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and jsonb_typeof(current_data->'state') = 'object'
  then
    current_data := current_data - 'state';
  end if;
  insert into public.gpr_history(schedule_id, kind, item_id, action, old_data, new_data, changed_by, changed_email)
  values (coalesce(new.schedule_id, old.schedule_id), item_kind, item_key, tg_op,
          previous_data, current_data, auth.uid(), auth.jwt()->>'email');
  return null;
end $$;
