-- Retain complete Moscow end-of-day snapshots and keep all edits in the audit.
create extension if not exists pg_cron;
create schema if not exists gpr_archive;
revoke all on schema gpr_archive from public, anon, authenticated;

create or replace function gpr_archive.cut_state(p_schedule text,p_day date)
returns jsonb language plpgsql stable security invoker set search_path='' as $fn$
declare cutoff timestamptz; taskmap jsonb; stagemap jsonb; opts jsonb; e record; restored jsonb; available_at timestamptz;
begin
 if p_day is null or p_day<date '2026-11-17' or p_day>(now() at time zone 'Europe/Moscow')::date then
  raise exception 'Выберите дату с 17.11.2026 по сегодняшний день';
 end if;
 cutoff=((p_day+1)::timestamp at time zone 'Europe/Moscow');
 select coalesce(jsonb_object_agg(id,data),'{}'::jsonb) into taskmap from public.gpr_items where schedule_id=p_schedule and kind='task';
 select coalesce(jsonb_object_agg(id,data),'{}'::jsonb) into stagemap from public.gpr_items where schedule_id=p_schedule and kind='stage';
 select data into opts from public.gpr_items where schedule_id=p_schedule and kind='meta' and id='settings';
 -- Reverse audit replay reconstructs the real state, including deleted positions.
 for e in select kind,item_id,action,old_data from public.gpr_history where schedule_id=p_schedule and changed_at>=cutoff and (kind in ('task','stage') or kind='meta' and item_id='settings') order by changed_at desc,id desc loop
  restored=case when e.action='INSERT' then null else e.old_data end;
  if e.kind='task' then
   if restored is null then taskmap=taskmap-e.item_id; else taskmap=jsonb_set(taskmap,array[e.item_id],restored); end if;
  elsif e.kind='stage' then
   if restored is null then stagemap=stagemap-e.item_id; else stagemap=jsonb_set(stagemap,array[e.item_id],restored); end if;
  else opts=restored;
  end if;
 end loop;
 if taskmap='{}'::jsonb or opts is null then return jsonb_build_object('available',false,'day',p_day,'historyStart','2026-11-17'); end if;
 select max(changed_at) into available_at from public.gpr_history where schedule_id=p_schedule and changed_at<cutoff and (kind in ('task','stage') or kind='meta' and item_id='settings');
 return jsonb_build_object('available',true,'day',p_day,'at',available_at,'historyStart','2026-11-17','state',jsonb_build_object('tasks',(select coalesce(jsonb_agg(value),'[]'::jsonb) from jsonb_each(taskmap)),'stages',(select coalesce(jsonb_agg(value),'[]'::jsonb) from jsonb_each(stagemap)),'settings',opts));
end $fn$;

revoke all on function gpr_archive.cut_state(text,date) from public, anon, authenticated;

-- Keep the public RPC shape and its access check.
create or replace function public.gpr_cut_state(p_schedule text,p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare result jsonb;
begin
 if not public.gpr_can_read(p_schedule) then
  raise exception 'График недоступен' using errcode='42501';
 end if;
 result:=gpr_archive.cut_state(p_schedule,p_day);
 if (result->>'available')::boolean then
  result:=jsonb_set(result,'{state,settings,historyStart}','"2026-11-17"'::jsonb);
 end if;
 return result;
end $fn$;
revoke all on function public.gpr_cut_state(text,date) from public;
grant execute on function public.gpr_cut_state(text,date) to anon,authenticated;

-- Atomic writes and dated states for the independent mockup schedule.
create or replace function public.gpr_mockup_save(p_schedule text, p_revision integer, p_changes jsonb default '[]', p_baseline_name text default null)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare c jsonb; n integer; r integer; snap jsonb; task_map jsonb; archive_id text; baseline_metadata jsonb; moment text := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
 if not coalesce(public.gpr_can_write(p_schedule),false) then raise exception 'Редактирование доступно только владельцу'; end if;
 perform pg_advisory_xact_lock(hashtextextended('gpr-mockup:'||p_schedule,0));
 if not exists(select 1 from public.gpr_items where schedule_id=p_schedule and kind='meta' and id='settings' and data->>'profile'='mockup') then raise exception 'Неверный профиль графика'; end if;
 select version into r from public.gpr_items where schedule_id=p_schedule and kind='meta' and id='revision' for update;
 if r is distinct from p_revision then raise exception 'График изменён в другом окне. Обновите страницу перед сохранением'; end if;
 if jsonb_typeof(p_changes)<>'array' or jsonb_array_length(p_changes)>500 then raise exception 'Некорректный пакет изменений'; end if;
 for c in select value from jsonb_array_elements(p_changes) loop
  if c->>'kind' not in ('task','stage') and not(c->>'kind'='meta' and c->>'id'='settings') then raise exception 'Недопустимый вид записи'; end if;
  if c->>'op'='delete' then
   delete from public.gpr_items where schedule_id=p_schedule and kind=c->>'kind' and id=c->>'id' and version=(c->>'version')::integer;
  elsif (c->>'version') is null then
   insert into public.gpr_items(schedule_id,kind,id,data)values(p_schedule,c->>'kind',c->>'id',c->'data');
  else
   update public.gpr_items set data=c->'data' where schedule_id=p_schedule and kind=c->>'kind' and id=c->>'id' and version=(c->>'version')::integer;
  end if;
  get diagnostics n = row_count;
  if n<>1 then raise exception 'Запись изменена другим пользователем. Обновите график'; end if;
 end loop;
 -- Read the secured rows once. Validate the snapshot in memory, avoiding
 -- repeated per-row RLS lookups inside predecessor/parent joins.
 select jsonb_build_object('tasks',coalesce(jsonb_agg(data order by (data->>'order')::numeric)filter(where kind='task'),'[]'),'stages',coalesce(jsonb_agg(data)filter(where kind='stage'),'[]'),'settings',coalesce((select data from public.gpr_items where schedule_id=p_schedule and kind='meta' and id='settings'),'{}')) into snap from public.gpr_items where schedule_id=p_schedule and kind in ('task','stage');
 select jsonb_object_agg(t->>'id',t) into task_map from jsonb_array_elements(snap->'tasks') t;
 if exists(select 1 from jsonb_array_elements(snap->'tasks') t cross join lateral jsonb_array_elements(coalesce(t->'preds','[]')) p where not (task_map ? (p->>'id'))) then raise exception 'Связь с отсутствующей работой'; end if;
 if exists(select 1 from jsonb_array_elements(snap->'tasks') t where t->>'parent' is not null and coalesce(task_map->(t->>'parent')->>'summary','false')<>'true') then raise exception 'Не найдена родительская группа'; end if;
 if exists(with recursive edges as materialized (
  select t->>'id' a,p->>'id' b from jsonb_array_elements(snap->'tasks') t cross join lateral jsonb_array_elements(coalesce(t->'preds','[]'))p
  union select t->>'id',t->>'parent' from jsonb_array_elements(snap->'tasks')t where t->>'parent' is not null
 ),walk as(select a,b,array[a] path,a=b cycle from edges union all select w.a,e.b,w.path||w.b,e.b=any(w.path||w.b) from walk w join edges e on e.a=w.b where not w.cycle)select 1 from walk where cycle) then raise exception 'Замкнутый круг в связях или группах'; end if;
 update public.gpr_items set data=jsonb_build_object('savedAt',moment) where schedule_id=p_schedule and kind='meta' and id='revision' returning version into r;
 -- The audit records every edit. Cron captures completed calendar days separately.
 if p_baseline_name is null then
  return jsonb_build_object('revision',r,'archiveId',null,'at',moment);
 end if;
 archive_id:='baseline-current';
 select jsonb_strip_nulls(jsonb_build_object('historyStart',data->'historyStart','deviationConvention',data->'deviationConvention'))
  into baseline_metadata from public.gpr_items
  where schedule_id=p_schedule and kind='meta' and id in ('baseline-current',snap->'settings'->>'initialBaseline','baseline-source')
  order by case when id='baseline-current' then 0 when id=snap->'settings'->>'initialBaseline' then 1 else 2 end
  limit 1;
 insert into public.gpr_items(schedule_id,kind,id,data)values(p_schedule,'meta',archive_id,
  jsonb_build_object('at',moment,'label',coalesce(nullif(trim(p_baseline_name),''),'Сохранение графика'),'state',snap)
  || coalesce(baseline_metadata,'{}'::jsonb))
 on conflict (schedule_id,kind,id) do update set data=excluded.data;
 return jsonb_build_object('revision',r,'archiveId',archive_id,'at',moment);
end $$;

-- Retain an audit entry for the save, without retaining full copies of the previous and current baseline.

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
  elsif item_kind = 'meta' and item_key ~ '^state-daily-[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    previous_data := previous_data - 'state';
    current_data := current_data - 'state';
  elsif tg_op = 'DELETE' and item_kind = 'meta'
    and item_key ~ '^state-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and previous_data->>'label' = 'Сохранение графика'
  then
    previous_data := previous_data - 'state';
  end if;
  insert into public.gpr_history(schedule_id, kind, item_id, action, old_data, new_data, changed_by, changed_email)
  values (coalesce(new.schedule_id, old.schedule_id), item_kind, item_key, tg_op,
          previous_data, current_data, auth.uid(), auth.jwt()->>'email');
  return null;
end $$;

create or replace function gpr_archive.capture_daily(p_day date)
returns integer language plpgsql security invoker set search_path='' as $fn$
declare
 snapshot_id text;
 selected_schedule text;
 result jsonb;
 inserted integer:=0;
 affected integer;
begin
 if p_day is null or p_day >= (now() at time zone 'Europe/Moscow')::date then
  raise exception 'Дневной снимок создаётся после окончания дня';
 end if;
 snapshot_id:='state-daily-'||to_char(p_day,'YYYY-MM-DD');

 -- Wait for pending edits before reconstructing the cutoff, and allow retries.
 if not pg_try_advisory_xact_lock(hashtextextended('gpr-daily-snapshot:'||snapshot_id,0)) then
  return 0;
 end if;
 if not exists (
  select 1 from public.gpr_schedules s
  where not s.archived and not exists (
   select 1 from public.gpr_items i where i.schedule_id=s.id and i.kind='meta' and i.id=snapshot_id
  )
 ) then return 0; end if;
 perform set_config('lock_timeout','4s',true);
 lock table public.gpr_items in share row exclusive mode;

 for selected_schedule in
  select s.id from public.gpr_schedules s
  where not s.archived and not exists (
   select 1 from public.gpr_items i where i.schedule_id=s.id and i.kind='meta' and i.id=snapshot_id
  )
  order by s.id
 loop
  result:=gpr_archive.cut_state(selected_schedule,p_day);
  if (result->>'available')::boolean and result->>'at' is not null then
   insert into public.gpr_items(schedule_id,kind,id,data)
   values(selected_schedule,'meta',snapshot_id,jsonb_build_object(
    'at',to_char((((p_day+1)::timestamp at time zone 'Europe/Moscow') - interval '1 millisecond') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'day',to_char(p_day,'YYYY-MM-DD'),
    'label','Дневной снимок',
    'state',result->'state'
   )) on conflict(schedule_id,kind,id) do nothing;
   get diagnostics affected=row_count;
   inserted:=inserted+affected;
  end if;
 end loop;
 return inserted;
end $fn$;
revoke all on function gpr_archive.capture_daily(date) from public, anon, authenticated;

-- Retry missing snapshots throughout the next day. The key is unique per Moscow day.
select cron.schedule(
 'gpr-end-of-day-snapshots',
 '12,27,42,57 * * * *',
 $job$select gpr_archive.capture_daily((now() at time zone 'Europe/Moscow')::date-1)$job$
);
