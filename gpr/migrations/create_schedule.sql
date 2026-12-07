create schema if not exists gpr_internal;
revoke all on schema gpr_internal from public;
grant usage on schema gpr_internal to authenticated;

create or replace function gpr_internal.create_schedule(p_title text, p_rows jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  new_schedule text := 'gpr-' || pg_catalog.gen_random_uuid();
  anchor text := 'root';
  today date := (now() at time zone 'Europe/Moscow')::date;
  calendar_days jsonb;
  entry jsonb;
  idx integer;
  level_no integer;
  previous_level integer := 0;
  ancestors text[] := array[anchor];
  item_id text;
  parent_id text;
  task_name text;
  start_day date;
  finish_day date;
  days integer;
  percent_done numeric;
  note_text text;
  is_group boolean;
begin
  if auth.uid() is null or public.gpr_role('') is distinct from 'owner' then
    raise exception 'Создание графиков доступно владельцу' using errcode = '42501';
  end if;
  p_title := trim(p_title);
  if p_title is null or char_length(p_title) not between 1 and 150 then
    raise exception 'Укажите название графика (до 150 символов)';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>2000 then
    raise exception 'В графике может быть до 2000 строк';
  end if;

  select jsonb_object_agg(d::text,'[["00:00","24:00"]]'::jsonb) into calendar_days from generate_series(1,7) d;
  insert into public.gpr_schedules(id,title,public_read,sort_order)
    values(new_schedule,p_title,false,1000);
  insert into public.gpr_items(schedule_id,kind,id,data) values
    (new_schedule,'meta','settings',jsonb_build_object(
      'title',p_title,'profile','mockup','flavor','custom','sourceDate',today,'historyStart',today,
      'projectStart',today,'allowUnscheduled',true,'keepPlanOnActual',true,'defaultPaper','A3',
      'minutesPerDay',1440,'inclusiveDuration',true,'defaultCalendar','calendar',
      'calendars',jsonb_build_object('calendar',jsonb_build_object('days',calendar_days,'exceptions','[]'::jsonb)))),
    (new_schedule,'meta','revision',jsonb_build_object('savedAt',now())),
    (new_schedule,'stage','works',jsonb_build_object('id','works','name','Работы','order',0)),
    (new_schedule,'task',anchor,jsonb_build_object(
      'id',anchor,'name',p_title,'stage','works','summary',true,'parent',null,'order',0,'num',0,
      'start',null,'finish',null,'calendar','calendar','percent',0,'preds','[]'::jsonb));

  for entry,idx in select value,ordinality::integer from jsonb_array_elements(p_rows) with ordinality loop
    level_no := (entry->>'level')::integer;
    task_name := trim(entry->>'name');
    percent_done := coalesce((entry->>'percent')::numeric,0);
    note_text := coalesce(entry->>'note','');
    if level_no is null or level_no not between 0 and least(20,previous_level+1) or (idx=1 and level_no<>0)
       or task_name is null or char_length(task_name) not between 1 and 500
       or char_length(note_text)>5000 or percent_done not between 0 and 100 then
      raise exception 'Проверьте название, вложенность и готовность в строке %',idx;
    end if;
    start_day := nullif(entry->>'start','')::date;
    finish_day := nullif(entry->>'finish','')::date;
    if (start_day is null)<>(finish_day is null) or finish_day<start_day
       or start_day<date '1900-01-01' or finish_day>date '2200-12-31'
       or finish_day-start_day>=20000 then
      raise exception 'Проверьте сроки в строке %',idx;
    end if;
    days := finish_day-start_day+1;
    is_group := coalesce((p_rows->idx->>'level')::integer>level_no,false);
    item_id := 'row-'||idx;
    parent_id := ancestors[level_no+1];
    ancestors[level_no+2] := item_id;
    previous_level := level_no;
    insert into public.gpr_items(schedule_id,kind,id,data)
    values(new_schedule,'task',item_id,jsonb_build_object(
      'id',item_id,'num',idx,'order',idx,'stage','works','name',task_name,'parent',parent_id,
      'summary',is_group,'ms',false,'calendar','calendar','start',start_day,'finish',finish_day,
      'dur',days,'workMinutes',coalesce((days-1)*1440,0),'percent',percent_done,
      'progressKnown',true,'progressMode','percent','preds','[]'::jsonb,'note',note_text,
      'facts','{}'::jsonb,'peopleFacts','{}'::jsonb,'open',0,'unit','','type','Работы','contractor',''));
  end loop;
  return new_schedule;
end $$;

revoke all on function gpr_internal.create_schedule(text,jsonb) from public;
grant execute on function gpr_internal.create_schedule(text,jsonb) to authenticated;

create or replace function public.gpr_create_schedule(p_title text,p_rows jsonb default '[]'::jsonb)
returns text language sql security invoker set search_path = ''
as $$ select gpr_internal.create_schedule(p_title,p_rows) $$;

revoke all on function public.gpr_create_schedule(text,jsonb) from public,anon;
grant execute on function public.gpr_create_schedule(text,jsonb) to authenticated;
