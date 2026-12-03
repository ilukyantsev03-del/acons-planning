create or replace function public.gpr_task_batch(p_schedule text, p_action text, p_tasks jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
 ids text[];
 revision integer;
 profile text;
 affected integer;
 missing_links integer := 0;
 restored_links integer := 0;
begin
 if not coalesce(public.gpr_can_write(p_schedule),false) then
  raise exception 'Редактирование доступно только владельцу' using errcode='42501';
 end if;
 if p_action is null or p_action not in ('delete','restore') or jsonb_typeof(p_tasks) is distinct from 'object' then
  raise exception 'Некорректная операция с работами';
 end if;
 select array_agg(k order by k) into ids from jsonb_object_keys(p_tasks) k;
 if coalesce(cardinality(ids),0) not between 1 and 500 then
  raise exception 'Выберите от 1 до 500 работ';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('gpr-mockup:'||p_schedule,0));
 select data->>'profile' into profile from public.gpr_items where schedule_id=p_schedule and kind='meta' and id='settings';
 select version into revision from public.gpr_items where schedule_id=p_schedule and kind='meta' and id='revision' for update;
 -- Also serialize direct edits made by the facade editor while checking the batch.
 perform 1 from public.gpr_items where schedule_id=p_schedule and kind in ('task','stage') order by kind,id for update;

 if p_action='delete' then
  select count(*) into affected from public.gpr_items where schedule_id=p_schedule and kind='task' and id=any(ids)
   and version::text=p_tasks->>id and not coalesce((data->>'summary')::boolean,false);
  if affected<>cardinality(ids) then raise exception 'Часть работ изменена или уже удалена. Обновите график.'; end if;
  update public.gpr_items t set data=jsonb_set(t.data,'{preds}',(
   select coalesce(jsonb_agg(p.value order by p.ordinality),'[]'::jsonb)
   from jsonb_array_elements(coalesce(t.data->'preds','[]')) with ordinality p
   where not (p.value->>'id'=any(ids))))
  where t.schedule_id=p_schedule and t.kind='task' and not (t.id=any(ids))
   and exists(select from jsonb_array_elements(coalesce(t.data->'preds','[]')) p where p->>'id'=any(ids));
  delete from public.gpr_items where schedule_id=p_schedule and kind='task' and id=any(ids);
 else
  if exists(select from public.gpr_items where schedule_id=p_schedule and kind='task' and id=any(ids)) then
   raise exception 'Часть работ уже восстановлена. Обновите список.';
  end if;
  with archived as materialized (
   select distinct on (h.item_id) h.item_id,h.old_data,h.changed_at
   from public.gpr_history h where h.schedule_id=p_schedule and h.kind='task' and h.action='DELETE' and h.item_id=any(ids)
   order by h.item_id,h.changed_at desc,h.id desc
  ), prepared as (
   select a.item_id,jsonb_set(a.old_data,'{preds}',coalesce(p.kept,'[]'::jsonb)) as data,coalesce(p.missing,0) as missing
   from archived a
   cross join lateral (
    select jsonb_agg(e.value order by e.ordinality) filter(where ok.allowed) as kept,
           count(*) filter(where not ok.allowed) as missing
    from jsonb_array_elements(coalesce(a.old_data->'preds','[]')) with ordinality e
    cross join lateral (select e.value->>'id'=any(ids) or exists(select from public.gpr_items t where t.schedule_id=p_schedule and t.kind='task' and t.id=e.value->>'id') as allowed) ok
   ) p
   where jsonb_typeof(a.old_data)='object' and not coalesce((a.old_data->>'summary')::boolean,false)
    and (a.old_data->>'parent' is null or exists(select from public.gpr_items parent where parent.schedule_id=p_schedule and parent.kind='task' and parent.id=a.old_data->>'parent' and parent.data->>'summary'='true'))
    and (profile='mockup' or exists(select from public.gpr_items stage where stage.schedule_id=p_schedule and stage.kind='stage' and stage.id=a.old_data->>'stage'))
  ), inserted as (
   insert into public.gpr_items(schedule_id,kind,id,data)
   select p_schedule,'task',item_id,data from prepared
   returning id
  )
  select count(i.id),coalesce(sum(p.missing),0) into affected,missing_links from prepared p left join inserted i on i.id=p.item_id;
  if affected<>cardinality(ids) then raise exception 'Запись отсутствует в архиве или её раздел удалён. Работы не восстановлены.'; end if;
  -- Recover a successor link only when audit proves it was removed by the same transaction
  -- and that successor's dependencies have not been edited since.
  with deleted as materialized (
   select distinct on (item_id) item_id,changed_at,id from public.gpr_history
   where schedule_id=p_schedule and kind='task' and action='DELETE' and item_id=any(ids)
   order by item_id,changed_at desc,id desc
  ), recovered as (
   select distinct on (s.id,d.item_id) s.id as successor,d.item_id,e.value as link
   from deleted d join public.gpr_history h on h.schedule_id=p_schedule and h.kind='task' and h.action='UPDATE' and h.changed_at=d.changed_at
   join public.gpr_items s on s.schedule_id=p_schedule and s.kind='task' and s.id=h.item_id and not (s.id=any(ids))
   cross join lateral jsonb_array_elements(coalesce(h.old_data->'preds','[]')) e
   where e.value->>'id'=d.item_id
    and not exists(select from jsonb_array_elements(coalesce(h.new_data->'preds','[]')) n where n->>'id'=d.item_id)
    and coalesce(s.data->'preds','[]'::jsonb)=coalesce(h.new_data->'preds','[]'::jsonb)
    and not exists(select from public.gpr_history later where later.schedule_id=p_schedule and later.kind='task' and later.item_id=s.id and later.id>h.id and (later.action<>'UPDATE' or later.old_data->'preds' is distinct from later.new_data->'preds'))
   order by s.id,d.item_id,h.id desc
  ), grouped as (
   select successor,jsonb_agg(link order by item_id) as links,count(*) as n from recovered group by successor
  ), updated as (
   update public.gpr_items t set data=jsonb_set(t.data,'{preds}',coalesce(t.data->'preds','[]')||g.links)
    from grouped g where t.schedule_id=p_schedule and t.kind='task' and t.id=g.successor returning g.n
  )
  select coalesce(sum(n),0) into restored_links from updated;
  if exists(with recursive edges as materialized (
   select t.id as a,p->>'id' as b from public.gpr_items t
   cross join lateral jsonb_array_elements(coalesce(t.data->'preds','[]')) p
   where t.schedule_id=p_schedule and t.kind='task'
   union
   select id,data->>'parent' from public.gpr_items where schedule_id=p_schedule and kind='task' and data->>'parent' is not null
  ), walk(a,b) as (
   select a,b from edges
   union
   select w.a,e.b from walk w join edges e on e.a=w.b
  ) select from walk where a=b) then raise exception 'Восстановление создаёт замкнутый круг в связях. Работы не восстановлены.'; end if;
 end if;
 if revision is not null then
  update public.gpr_items set data=jsonb_build_object('savedAt',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
   where schedule_id=p_schedule and kind='meta' and id='revision';
 end if;
 return jsonb_build_object('count',affected,'missingLinks',missing_links,'successorLinks',restored_links);
end;
$$;
revoke all on function public.gpr_task_batch(text,text,jsonb) from public,anon;
grant execute on function public.gpr_task_batch(text,text,jsonb) to authenticated;
