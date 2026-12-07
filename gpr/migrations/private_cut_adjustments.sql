-- Historical report adjustments are visible and writable only by the schedule owner.
-- Restrictive policies preserve the existing public schedule and member permissions.
create policy gpr_items_private_cut_adjustments
on public.gpr_items as restrictive for all to public
using (
  kind <> 'meta' or id not like 'cut-adjustment-%'
  or (select public.gpr_role(schedule_id)) = 'owner'
)
with check (
  kind <> 'meta' or id not like 'cut-adjustment-%'
  or (select public.gpr_role(schedule_id)) = 'owner'
);

create policy gpr_history_private_cut_adjustments
on public.gpr_history as restrictive for select to public
using (
  kind <> 'meta' or item_id not like 'cut-adjustment-%'
  or (select public.gpr_role(schedule_id)) = 'owner'
);
