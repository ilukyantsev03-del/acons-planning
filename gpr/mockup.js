'use strict';
(async function(){
const ScheduleTools=window.GPR_SCHEDULE_TOOLS,E=window.GPR_TASK_ENTRY,W=window.GPR_WORKSPACE,Core=window.GPR_MOCKUP_CORE,C={...Core,progress:(t,day=W.asOf())=>Core.progress(t,day),rollup:(d,day=W.asOf())=>Core.rollup(d,day),progressStats:(ts,day=W.asOf())=>Core.progressStats(ts,day)},$=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=s=>s?C.date(s).slice(8,10)+'.'+C.date(s).slice(5,7)+'.'+C.date(s).slice(2,4):'—',nf=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:1}),signed=(n,unit='')=>(n>0?'+':'')+nf(n)+unit;
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const client=window.supabase.createClient(window.GPR_CONFIG.url,window.GPR_CONFIG.publishableKey,{global:{fetch:window.GPR_SAVE_NOTICE.watchFetch(window.GPR_CONFIG.url)},auth:{storageKey:'gpr-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const sid=new URL(location.href).searchParams.get('schedule')||'mockup-block2';
const Critical=window.GPR_CRITICAL_PATH;
const criticalToolbar=Critical.mount($('criticalToolbar'),()=>render(),{openTask:id=>openEditor(id)});
let mockCritical=null;
function refreshMockCritical(){
 const nodes=shown.tasks.filter(t=>!t.hidden).map(t=>({
  ...t,start:C.time(t.start)/C.DAY,finish:C.time(t.finish)/C.DAY,
  milestone:!!t.ms,complete:!!t.actualFinish||C.progress(t)>=100
 }));
 criticalToolbar.setTargets(nodes);
 const scheduled=Object.fromEntries(shown.tasks.map(t=>[t.id,t]));
 const target=criticalToolbar.target(),baselineDate=target?base?.tasks?.find(t=>t.id===target)?.finish:null;
 mockCritical=Critical.analyse(nodes,{
  target,deadline:C.time(target?baselineDate:shown.settings.deadline)/C.DAY,
  gap:(source,successor,p)=>{
   const sourceTask=scheduled[source.id],task=scheduled[successor.id];
   const calendar=shown.settings.calendars[task.calendar||shown.settings.defaultCalendar];
   if(!calendar)return NaN;
   const workMinutes=Number.isFinite(task.workMinutes)?task.workMinutes:C.workBetween(task.start,task.finish,calendar);
   const start=C.required({...task,workMinutes,preds:[p],constraintType:null},{[source.id]:sourceTask},shown.settings);
   return (C.time(task.start)-C.time(start))/C.DAY;
  }
 });
 criticalToolbar.show(mockCritical,!!baselineDate);
}
let canCreateSchedules=false,live=null,shown=null,prior=null,base=null,baseVersion=null,loadedBaselineId='',versions=new Map,revision=0,owner=false,session=null,busy=false,historical=false,view='gantt',zoom='day',collapsed=new Set,draft=null,dirty=false,stateAt='',previousAt='';
const privateTitles={'finishing-main':'Отделка и инженерка — ГК, РБЗ, ГЛ'},isPrivate=()=>!!privateTitles[sid];
const isCombined=()=>live?.settings.flavor==='combined';
const allowsUnscheduled=()=>isLifts()||!!live?.settings.allowUnscheduled;
const keepPlanDates=()=>isLifts()||!!live?.settings.keepPlanOnActual;
const isLifts=()=>live?.settings.flavor==='lifts'||sid==='lifts-main';
const workMinutes=days=>Math.max(0,days-(live?.settings.inclusiveDuration?1:0))*live.settings.minutesPerDay;
const isExcel=()=>live?.settings.minutesPerDay===1440,isParking=()=>live?.settings.flavor==='parking'||sid==='parking-main';
const isFinishing=()=>live?.settings?.flavor==='finishing'||sid==='finishing-main',progressLabel=t=>window.GPR_FINISHING.label(t,t.summary?C.progress:item=>window.GPR_CUTS.displayProgress(C.progress(item)),nf);
const error=e=>{$('message').textContent=e.message||String(e);$('message').hidden=false;},clearError=()=>{$('message').hidden=true;},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const response=async q=>{const r=await q;if(r.error)throw r.error;return r.data;};
async function paginate(make){const rows=[];for(let off=0;;off+=500){const r=await response(make().range(off,off+499));rows.push(...r);if(r.length<500)return rows;}}
function setAccess(){const edit=owner&&!historical&&!busy;$('accessStatus').textContent=owner?(historical?'Владелец · исторический просмотр':'Владелец · редактирование'):'Только просмотр · вход не требуется';$('addTask').hidden=$('addBaseline').hidden=!edit;$('login').hidden=!!session;$('logout').hidden=!session;$('saveStatus').textContent=busy?'Сохранение…':'Данные загружены';}
async function listSchedules(){const list=await response(client.from('gpr_schedules').select('id,title').eq('archived',false).order('sort_order').order('id'));$('scheduleSelect').innerHTML=(isPrivate()&&!list.some(s=>s.id===sid)?`<option value="${esc(sid)}" selected>${esc(privateTitles[sid])} · вход владельца</option>`:'')+list.map(s=>`<option value="${esc(s.id)}" ${s.id===sid?'selected':''}>${esc(s.title)}</option>`).join('');ScheduleTools.addOption($('scheduleSelect'),canCreateSchedules);}
function lockPrivate(){
 $('criticalToolbar').hidden=true;criticalToolbar.clear();mockCritical=null;
 owner=false;live=shown=prior=base=null;loadedBaselineId='';baseVersion=null;refreshWorkOptions();versions.clear();revision=0;dirty=false;closeEditor(true);document.body.classList.add('private-locked');$('metrics').innerHTML='';window.GPR_REPORT.close(document);if($('printDialog').open)$('printDialog').close();$('baselineSelect').replaceChildren();$('finishingFilters')?.remove();$('workspace').innerHTML='<div class="m-empty">График доступен владельцу после входа. Используйте кнопку «Войти для редактирования».</div>';setAccess();$('accessStatus').textContent='Закрытый график · требуется вход';
}
async function load({duringSave=false}={}){if(busy&&!duringSave)return;if(dirty&&!confirm('Закрыть несохранённые изменения карточки?'))return;clearError();closeEditor(true);const firstAuth=await client.auth.getSession();if(firstAuth.error)throw firstAuth.error;session=firstAuth.data.session;canCreateSchedules=!!session&&await ScheduleTools.canCreate(client);await listSchedules();const rows=await paginate(()=>client.from('gpr_items').select('kind,id,data,version').eq('schedule_id',sid).or('kind.neq.meta,id.in.(settings,revision)').order('kind').order('id'));
 const data={tasks:[],stages:[],settings:{}};versions=new Map;for(const r of rows){versions.set(r.kind+'/'+r.id,r.version);if(r.kind==='task')data.tasks.push(r.data);if(r.kind==='stage')data.stages.push(r.data);if(r.id==='settings'&&r.kind==='meta')data.settings=r.data;if(r.id==='revision'&&r.kind==='meta')revision=r.version;}
 if(!rows.length&&(isPrivate()||sid.startsWith('gpr-'))){lockPrivate();throw Error('Войдите под аккаунтом владельца: график закрыт на время интеграции и тестирования.');}
 if(data.settings.profile!=='mockup')throw Error('Этот график открывается в основном интерфейсе.');C.validate(data);live=data;
 if(!shown&&data.settings.flavor==='custom'){
  const dates=data.tasks.flatMap(t=>[t.start,t.finish]).filter(Boolean).map(C.date).sort();
  if(dates.length){
   const from=C.time(dates[0]),to=Math.min(C.time(dates.at(-1)),from+729*C.DAY);
   $('rangeStart').value=C.date(from);$('rangeEnd').value=C.date(to);
  }
 }
 const auth=await client.auth.getSession();if(auth.error)throw auth.error;session=auth.data.session;owner=(await response(client.rpc('gpr_role',{p_schedule:sid})))==='owner';
 await Promise.all([listSchedules(),loadBaselines()]);$('title').textContent=data.settings.title;
 document.title=data.settings.title+' · ГПР';document.body.classList.toggle('mockup-profile',sid==='mockup-block2');document.body.classList.toggle('parking-profile',isParking());document.body.classList.toggle('lifts-profile',isLifts());document.body.classList.remove('private-locked');setupFlavor();$('views').querySelector('[data-view="compare"]').textContent='Срез / динамика';await selectStates();cuts.invalidate();setAccess();await shareView.ready();}
let finishingSetup=false;
let combinedSetup=false;
function setupFlavor(){
 if(isCombined()){if(!combinedSetup){$('hideDone').checked=!!live.settings.defaultHideDone;combinedSetup=true;}document.body.classList.add('combined-profile');}

 $('parkingVolumes').hidden=!isParking();
 if(isLifts()&&!$('liftsMilestones')){const label=document.createElement('label');label.className='inline';label.innerHTML='<input type="checkbox" id="liftsMilestones" checked> Ключевые даты';$('mainFilterRow').append(label);$('liftsMilestones').onchange=render;}
 if(!isFinishing())return;document.body.classList.remove('private-locked');document.title='Отделка и инженерка · ГПР';document.body.classList.add('finishing-profile');$('reportDate').parentElement.firstChild.textContent='Срез на ';$('compare').textContent='Обновить срез';$('views').querySelector('[data-view="compare"]').textContent='Срез к базовому плану';$('paper').value='A3';if(!$('categoryLegend')){const legend=document.createElement('span');legend.id='categoryLegend';legend.innerHTML='<i class="swatch category-finishing"></i>Отделка <i class="swatch category-engineering"></i>Инженерка';document.querySelector('.mock-legend').prepend(legend);}
 let filters=$('finishingFilters');if(!filters){filters=document.createElement('div');filters.id='finishingFilters';filters.className='mock-toolbar finishing-filters';$('groupFilter').parentElement.before(filters);}
 if(!finishingSetup){if(!rememberedRowMode)$('rowMode').value='flat';live.tasks.filter(t=>t.summary&&t.floor!==undefined).forEach(t=>collapsed.add(t.id));finishingSetup=true;}
}
function finishingFields(t,ro){return `<div class="sect">Расположение и раздел</div><div class="g3">${['building','block','floor'].map((k,i)=>field(['Здание','Блок','Этаж'][i],'task-'+k,t[k],'text',ro||!t.summary)).join('')}</div><div class="g2">${field('Раздел','task-category',t.category,'text',ro)}<datalist id="entryCategories">${[...new Set(shown.tasks.map(x=>x.category).filter(Boolean))].map(x=>`<option value="${esc(x)}">`).join('')}</datalist>${field('Номер помещения','task-room',t.room,'text',ro)}</div>${field('Помещение / зона','task-roomName',t.roomName,'text',ro)}${!t.summary?`<label class="chk"><input type="checkbox" id="volumeProgress" ${t.progressMode==='volume'?'checked':''} ${ro?'disabled':''}> Считать готовность по объёму и дневному факту</label>`:''}${(t.importNotes||[]).length?`<div class="warnbox">${t.importNotes.map(esc).join('<br>')}</div>`:''}${field('Длительность из Excel (исходная)','sourceDuration',t.sourceDuration==null?'':Math.ceil(t.sourceDuration),'text',true)}`;}
async function loadBaselines(){
 const picker=$('baselineSelect');
 const source=live?.settings?.initialBaseline||'baseline-source';
 const ids=[...new Set(['baseline-current',source,'baseline-source'])];
 const rows=await response(client.from('gpr_items').select('id,label:data->>label').eq('schedule_id',sid).eq('kind','meta').in('id',ids));
 const active=ids.map(id=>rows.find(r=>r.id===id)).find(Boolean);
 picker.innerHTML=active?`<option value="${esc(active.id)}">${esc(active.label||'Базовый план')}</option>`:'';
 picker.value=active?.id||'';
 await selectBase();
}
async function selectBase(){
 const picker=$('baselineSelect'),id=picker.value;
 if(!id){base=null;baseVersion=null;loadedBaselineId='';return;}
 try{
  const r=await response(client.from('gpr_items').select('data,version').eq('schedule_id',sid).eq('kind','meta').eq('id',id).single());
  if(picker.value!==id)return;
  base=r.data.state;baseVersion=r.version;loadedBaselineId=id;
 }catch(e){if(picker.value===id)picker.value=loadedBaselineId;throw e;}
}
async function stateOn(day){const r=await response(client.rpc('gpr_cut_state',{p_schedule:sid,p_day:day}));return r.available?{state:r.state,at:r.at}:null;}
async function selectStates(){clearError();const day=$('reportDate').value;if($('lookAhead').value){$('rangeStart').value=day;$('rangeEnd').value=C.date(C.time(day)+(+$('lookAhead').value-1)*C.DAY);}historical=day<today;let state=null;if(historical)state=await stateOn(day);shown=historical?(state?.state||null):C.copy(live);stateAt=state?.at||'';if(shown)C.rollup(shown);
 const prevDay=view==='history'?$('compareDate').value:'';const earlier=prevDay&&prevDay<day?await stateOn(prevDay):null;prior=earlier?.state||null;previousAt=earlier?.at||'';if(prior)C.rollup(prior,prevDay);
 $('notice').textContent=!shown?`На выбранную дату сохранённого состояния нет. История начинается с ${fmt(live.settings.historyStart||live.settings.sourceDate)}.`:!prior?`Исходная редакция: ${fmt(live.settings.sourceDate)}. На ${fmt(prevDay)} состояния нет — изменение за период не вычисляется.`:`Сравнение с состоянием на ${fmt(previousAt)} (последнее сохранение к ${fmt(prevDay)}). Изменения без новых сохранений не предполагаются.`;
 if(historical&&state)$('notice').textContent+=` Показан архив на ${fmt(stateAt)}; редактирование доступно для текущего состояния.`;
 if(day>today)$('notice').textContent+=' Будущая дата не является прогнозом готовности: показано последнее текущее состояние.';
 if(isFinishing())$('notice').textContent=!shown?`На ${fmt(day)} сохранённого состояния нет. История начинается с ${fmt(live.settings.historyStart)}.`:`Срез на ${fmt(day)}: ${historical?'сохранённый':'текущий'} график относительно действующего базового плана. ${day>today?'На будущую дату показаны плановые сроки, без прогноза факта.':''}`;
 if(view!=='history'&&shown)$('notice').textContent=`Срез на ${fmt(day)}: ${historical?'сохранённый':'текущий'} график относительно действующего базового плана.${historical?' Последнее сохранение: '+fmt(stateAt)+'.':''}`;if(shown)$('notice').textContent+=' Готовность разделов — среднее по всем работам; пустой процент = 0.';setAccess();render();}
function baseBy(){const by=Object.fromEntries((base?.tasks||[]).map(t=>[t.id,t]));if(isParking()&&shown){const children=new Map;for(const t of shown.tasks){if(!children.has(t.parent))children.set(t.parent,[]);children.get(t.parent).push(t);}const leaves=id=>(children.get(id)||[]).flatMap(t=>t.summary?leaves(t.id):[t]);for(const t of shown.tasks)if(t.summary&&!by[t.id]){const ls=leaves(t.id).map(x=>by[x.id]).filter(Boolean);if(ls.length)by[t.id]={id:t.id,start:ls.map(x=>x.start).sort()[0],finish:ls.map(x=>x.finish).sort().at(-1)};}}return by;}
const parkingRank=t=>({'Сваи':1,'Земляные работы и анкеры':2,'Монолит':3}[t.section]||4);
function calendarPeriod(){
 const a=$('rangeStart').value,b=$('rangeEnd').value,valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&+s.slice(0,4)>=1900&&+s.slice(0,4)<=2200;
 return valid(a)&&valid(b)&&a<=b&&(C.time(b)-C.time(a))/C.DAY<730?{a,b}:null;
}
function workScope(complete=false){
 const period=!complete&&$('periodOnly').checked?calendarPeriod():null;
 const picker=window.GPR_TASK_PICKER,match=picker.workSearch($('search').value,()=>picker.catalog(shown.tasks).numbers,t=>[
  t.name,t.note,isCombined()?window.GPR_COMBINED.metadata(t)+' '+(t.num||'')+' '+(t.status||''):'',
  isFinishing()?window.GPR_FINISHING.metadata(t)+' '+(t.contractor||''):''
 ]);
 const horizon=complete?0:+$('lookAhead').value,day=$('reportDate').value;
 const end=horizon?C.date(C.time(day)+(horizon-1)*C.DAY):'';
 return t=>{
  if(t.hidden||isLifts()&&t.ms&&!$('liftsMilestones')?.checked)return false;
  if(period&&(t.summary||!window.GPR_REPORT.overlaps(t,period.a,period.b)))return false;
  if(!match(t))return false;
  if(!complete&&$('hideDone').checked&&!t.summary&&C.progress(t)>=100)return false;
  return !horizon||t.summary||window.GPR_REPORT.overlaps(t,day,end)||$('includeOverdue').checked&&C.date(t.finish)<day&&(t.progressKnown===false||C.progress(t)<100);
 };
}
function treeRows(allLeaves=false,printStructure=false,complete=false,showParkingZones=false,startFilter=null){if(!shown)return[];const scope=workScope(complete),q=$('search').value.trim(),group=$('groupFilter').value,by=Object.fromEntries(shown.tasks.map(t=>[t.id,t])),keep=new Set;const below=(t,id)=>{for(let n=t;n;n=by[n.parent])if(n.id===id)return true;return false;};
 for(const t of shown.tasks){if(!scope(t)||startFilter&&!startFilter(t)||!t.summary&&!W.accepts(t))continue;if(t.summary&&(W.active()||shown.tasks.some(x=>x.parent===t.id)))continue;if(group&&!below(t,group))continue;keep.add(t.id);let p=by[t.parent];while(p){keep.add(p.id);p=by[p.parent];}}
 if(!printStructure&&(allLeaves||$('rowMode').value==='flat'))return shown.tasks.filter(t=>!t.summary&&keep.has(t.id)).sort((a,b)=>isParking()?parkingRank(a)-parkingRank(b)||a.order-b.order:(a.start||'9999').localeCompare(b.start||'9999')||a.order-b.order).map(t=>({t,depth:0}));const rows=[];function walk(parent,depth){for(const t of C.children(shown,parent)){if(!keep.has(t.id))continue;const skipZone=!showParkingZones&&isParking()&&t.summary&&t.parent&&['parking-section-1','parking-section-2'].includes(t.parent);if((t.parent||!t.summary)&&!skipZone)rows.push({t,depth:Math.max(0,depth-1)});if(t.summary&&(skipZone||(allLeaves||!collapsed.has(t.id)||q||group||$('periodOnly').checked||$('lookAhead').value||startFilter||W.active()||isFinishing()&&window.GPR_FINISHING.active(document))))walk(t.id,depth+(skipZone?0:1));}}walk(null,0);return rows;}
function metrics(){if(!shown){$('metrics').innerHTML='';return;}const leaf=shown.tasks.filter(t=>!t.summary),ready=leaf.reduce((s,t)=>s+C.progress(t),0)/(leaf.length||1),pmap=new Map((prior?.tasks||[]).map(t=>[t.id,t])),comparable=leaf.filter(t=>pmap.has(t.id));const delta=prior?comparable.reduce((s,t)=>s+C.progress(t)-C.progress(pmap.get(t.id)),0)/(comparable.length||1):null,bb=baseBy();const late=leaf.filter(t=>t.finish&&bb[t.id]?.finish&&C.date(t.finish)>C.date(bb[t.id].finish)).length,finish=leaf.map(t=>t.finish).filter(Boolean).sort().at(-1);
 $('metrics').innerHTML=[['Готовность графика',nf(C.progressStats(leaf).value)+'%'],[isFinishing()||isParking()?'Статус заполнен':'За период',isFinishing()||isParking()?leaf.filter(t=>t.progressKnown!==false).length+' / '+leaf.length:delta===null?'Нет данных':signed(delta,' п.п.')],['Позже базы',late+' работ'],['Окончание графика',fmt(finish)],['Работ / вех',leaf.length]].map(([label,value])=>`<div class="kpi"><b>${value}</b><span>${label}</span></div>`).join('');}
let locationSource=null,locationMap=null;
function locationLabel(t,includeNote=true){if(isCombined())return window.GPR_COMBINED.metadata(t);if(shown?.settings.flavor==='parking')return [t.section,t.zone,t.floor?'Этаж / № '+t.floor:'',t.resourceName,includeNote?t.note:null].filter(Boolean).join(' · ');if(isFinishing())return window.GPR_FINISHING.metadata(t);if(!shown)return '';if(locationSource!==shown){locationSource=shown;locationMap=new Map(shown.tasks.map(t=>[t.id,t]));}const by=locationMap,names=[];for(let p=by.get(t.parent);p&&p.parent;p=by.get(p.parent))names.unshift(p.name);return [...names,t.zone].filter(Boolean).join(' · ');}
function nameCell(t,depth,reminder=false){const details=t.summary?'':(sid==='mockup-block2'?[t.zone,t.contractor,t.unit]:[locationLabel(t),t.contractor,t.unit]).filter(Boolean).join(' · ');return `<td class="mock-name" data-open="${esc(t.id)}" style="padding-left:${12+depth*12+36}px">${`<span class="mock-work-number" title="Номер работы как в печати">${window.GPR_TASK_BATCH.number(t,window.GPR_TASK_PICKER.catalog(shown.tasks).numbers.get(t.id)||'',owner&&!historical&&view==='gantt'&&!W.facts())}</span>`}${reminder?StartConfirmation.button(t,owner,esc):''}<strong title="${esc(t.name)}">${t.summary?`<span data-collapse="${esc(t.id)}">${collapsed.has(t.id)?'▸':'▾'}</span> `:t.ms&&sid!=='mockup-block2'?'◇ ':''}${esc(t.name)}</strong>${owner&&!historical?E.button(t.id,t.summary,esc):''}${details?`<small title="${esc(details)}">${esc(details)}</small>`:''}</td>`;}
function statusCell(t){
 if(t.summary)return '<td class="mock-status"></td>';
 const date=W.asOf(),cuts=window.GPR_CUTS,status=cuts.taskStatus(t,date),editable=owner&&!historical;
 return `<td class="mock-status task-status-${status.kind}">${editable?`<select class="statusin" data-status="${esc(t.id)}" aria-label="Статус работы ${esc(t.name)}">${cuts.statusOptions(t,date)}</select>`:esc(status.label)}</td>`;
}
function percentCell(t){const hint=t.summary?`Средняя готовность по всем ${t.progressTotal||0} работам группы; пустой процент = 0. Фильтр периода и скрытие строк не меняют итог.`:'Готовность, %; пустое значение = 0';return `<td class="percent" title="${esc(hint)}">${owner&&!historical&&!t.summary?`<span class="percent-edit"><input type="number" min="0" max="100" step="0.1" data-percent="${esc(t.id)}" value="${window.GPR_CUTS.displayProgress(C.progress(t))}" placeholder="0" aria-label="Готовность ${esc(t.name)}, %"><span>%</span></span>`:progressLabel(t)}</td>`;}
async function saveCalendarFact(id,day,raw){
 await inlineEdits.flush();
 if(dirty)throw Error('Сначала сохраните карточку.');
 const next=C.copy(live),t=next.tasks.find(x=>x.id===id);
 if(!t||t.summary)throw Error('Работа не найдена');
 if(raw!==''&&(!Number.isFinite(+raw)||+raw<0))throw Error('Объём — число ≥ 0');
 if(!(t.vol>0))throw Error('Сначала задайте общий объём и единицу в карточке работы.');
 W.putFact(t,day,raw,today,Core.progress(t,today));
 if(t.progressMode!=='percent'&&t.status==='completed'){t.status='';t.closed=false;}
 t.progressKnown=true;
 t.percent=C.progress(t);
 if(day<=today){
  if(t.actualFinish&&t.percent<100){
   if(!confirm('Факт меньше полного объёма. Снять фактическое окончание?')){render();return;}
   t.correctedActualFinish=t.actualFinish;
   t.actualFinish=null;
  }
  window.GPR_CUTS.syncTaskCompletion(t,t.percent);
 }
 C.rollup(next);
 await commit(next,'Дневной факт сохранён');
}
function durationValue(t){if(t.dur==null&&!t.start)return null;return Math.ceil(t.summary?C.workBetween(t.start,t.finish,shown.settings.calendars[t.calendar||shown.settings.defaultCalendar])/shown.settings.minutesPerDay+(shown.settings.inclusiveDuration?1:0):t.dur);}
function durationCell(t){return `<td class="duration">${owner&&!historical&&!t.summary&&!t.ms&&(!t.actualFinish||keepPlanDates())?`<input type="number" min="1" step="1" data-duration="${esc(t.id)}" value="${t.dur==null?'':Math.ceil(t.dur)}" aria-label="Длительность ${esc(t.name)}" title="${isExcel()?'Календарных дней Excel':'Рабочих дней MPP'}. Enter — сохранить">`:durationValue(t)==null?'—':nf(durationValue(t))}</td>`;}
function shiftCell(t,b){const n=t.finish&&b?.finish?(C.time(C.date(t.finish))-C.time(C.date(b.finish)))/C.DAY:null;return `<td class="shift ${n>0?'bad':n<0?'good':'muted'}">${n===null?'—':signed(n,' дн.')}</td>`;}
function refreshWorkOptions(tasks=shown?.tasks||[]){
 const specs=[],selects=[];
 const isFinish=isFinishing(),isLift=isLifts(),combined=isCombined(),groupFilter=$('groupFilter');
 const custom=isFinish||isLift||combined;
 groupFilter.hidden=custom;
 if(custom)groupFilter.value='';
 if(isFinish&&$('finishingFilters')){
  const host=$('finishingFilters');
  const onChange=render;
  specs.push(...window.GPR_FINISHING.dimensions({tasks}).map((spec,i)=>({...spec,host,onChange,level:i<3?i:undefined})));
 }else if(isLift){
  const groups=[...new Map(tasks.filter(t=>t.summary&&!t.hidden).map(t=>[t.id,t])).values()].sort((a,b)=>a.order-b.order);
  const items=groups.filter(t=>t.parent==='lifts-root').map(t=>({value:t.building||t.name,label:t.name}));
  const liftItems=groups.filter(t=>t.parent&&t.parent!=='lifts-root'&&t.name!=='Ключевые даты').map(t=>({value:t.id,label:t.building+' · '+t.name,title:t.name}));
  specs.push({key:'buildings',label:'Здания',items,level:0,valueOf:t=>t.building||''},
   {key:'liftGroups',label:'Лифты',items:liftItems,level:1,valueOf:t=>t.parent||''});
 }else if(combined)specs.push(...window.GPR_COMBINED.dimensions({tasks}).map((spec,i)=>({...spec,level:i})));
 else{
  const by=new Map(tasks.map(t=>[t.id,t]));
  const ancestors=t=>{const ids=[];for(let p=by.get(t.parent);p&&!ids.includes(p.id);p=by.get(p.parent))ids.push(p.id);return ids;};
  const items=[...by.values()].filter(t=>t.summary&&!t.hidden&&by.get(t.parent)?.parent===null).map(t=>({value:t.id,label:t.name}));
  selects.push({key:'groupFilter',select:groupFilter,selected:groupFilter.value,items,allLabel:'Все группы',valueOf:ancestors});
 }
 W.refreshFilters(tasks,{specs,selects,showNames:!isFinish,showContractors:!isFinish,
  visible:workScope(isParking()&&view==='parkingVolumes')});
}
const StartConfirmation=window.GPR_START_CONFIRMATION;
function needsStartConfirmation(task,day){
 return StartConfirmation.needed(task,C.date(task.start),day,window.GPR_CUTS.taskStatus(task,day).kind,C.progress(task,day));
}
function render(){const showStartReminders=!!shown&&!historical&&!cuts.active&&view==='gantt'&&!W.facts();
 $('startReminderFilter').hidden=!showStartReminders;
 holidays.update();$('criticalToolbar').hidden=!shown||cuts.active||view!=='gantt'||W.facts();if(cuts.active){cuts.render();return;}refreshWorkOptions();if(shown)renderSelectionMetrics();$('collapse').hidden=$('rowMode').value==='flat';metrics();const work=$('workspace'),sl=work.scrollLeft,st=work.scrollTop;if(!shown){work.innerHTML='<div class="m-empty">Нет сохранённого состояния на эту дату. Выберите дату не ранее начала истории графика.</div>';return;}
 const reminderDay=StartConfirmation.today();
 const startFilter=showStartReminders&&$('startReminderOnly').checked?t=>needsStartConfirmation(t,reminderDay):null;
 const rows=treeRows(false,false,false,false,startFilter),bb=baseBy();if(isParking()&&view==='parkingVolumes'){window.GPR_PARKING_VOLUMES.render(work,{tasks:treeRows(true,false,true).map(r=>r.t),asOf:W.asOf(),progress:t=>C.progress(t),canEdit:owner&&!historical&&!busy,openTask:id=>openEditor(id),saveFact:saveCalendarFact,error});return;}work.classList.remove('parking-analytics');if(W.facts()){W.calendar(work,rows.map(({t})=>({...t,context:locationLabel(t),percentLabel:progressLabel(t)})),$('rangeStart').value,$('rangeEnd').value,owner&&!historical&&!busy,saveCalendarFact);return;}if(view==='compare'){$('workspace').innerHTML=window.GPR_FINISHING.cut(rows,bb,$('reportDate').value,{C,esc,fmt,nf,nameCell,durationCell,percentCell});bindRows();return;}if(view==='history'){renderComparison(rows);return;}
 refreshMockCritical();
 const criticalEnabled=criticalToolbar.active();
 const start=C.time($('rangeStart').value),end=C.time($('rangeEnd').value),days=Math.round((end-start)/C.DAY)+1,cell={day:26,week:10,month:4}[zoom];if(!Number.isFinite(days)||days<1||days>730){work.innerHTML='<div class="m-empty">Выберите период от 1 до 730 дней.</div>';return;}const width=days*cell,x=s=>(C.time(s)-start)/C.DAY*cell,ps=new Map((prior?.tasks||[]).map(t=>[t.id,t]));let months='',dayHead='',off='';
 const markerDay=$('reportDate').value||today,cal=shown.settings.calendars[shown.settings.defaultCalendar];for(let d=0;d<days;d++){const n=start+d*C.DAY,dt=new Date(n),label=dt.toLocaleDateString('ru-RU',{month:'short',year:'numeric',timeZone:'UTC'}),iso=C.date(n),ex=(cal.exceptions||[]).find(e=>iso>=e.from&&iso<=e.to),nonwork=ex?!ex.working:!(cal.days[String(dt.getUTCDay()||7)]||[]).length;
 if(d===0||dt.getUTCDate()===1){let nmonth=Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth()+1,1),w=Math.min(days-d,(nmonth-n)/C.DAY)*cell;months+=`<div class="mock-month" style="left:${d*cell}px;width:${w}px">${esc(label)}</div>`;}
 if(zoom==='day'||(zoom==='week'&&dt.getUTCDay()===1))dayHead+=`<div class="mock-day${dt.getUTCDay()===0?' sunday-date':nonwork?' off':''}${zoom==='day'&&iso===markerDay?' calendar-date-current':''}" style="left:${d*cell}px;width:${zoom==='day'?cell:7*cell}px">${dt.getUTCDate()}${zoom==='day'?`<small>${['вс','пн','вт','ср','чт','пт','сб'][dt.getUTCDay()]}</small>`:''}</div>`;
 if(nonwork||dt.getUTCDay()===0)off+=`<div class="mock-off${dt.getUTCDay()===0?' sunday-band':''}" style="left:${d*cell}px;width:${cell}px"></div>`;}
 const todayX=x(markerDay)+cell/2,todayLine=todayX>=0&&todayX<width?`<div class="mock-today" style="left:${todayX}px" title="Состояние на ${fmt(markerDay)}"></div>`:'';
 const barRange=t=>{
  const span=window.GPR_REPORT.calendarSpan(C.date(t.start),C.date(t.finish));
  if(!span)return null;
  const left=x(span.start),right=x(span.end);
  return right>0&&left<width?{left,width:right-left}:null;
 };
 const barStyle=({left,width})=>`left:${left}px;width:${width}px`;
 const band=(t,cls)=>{const range=barRange(t);return range?`<div class="${cls}" style="${barStyle(range)}"></div>`:'';};
 const showContractor=W.showContractor();
 const body=rows.map(({t,depth},index)=>{
 const reminder=showStartReminders&&needsStartConfirmation(t,reminderDay);
 const previous=rows[index-1]?.t,zoneBreak=isParking()&&!t.summary&&t.section==='Земляные работы и анкеры'&&(!previous||previous.summary||previous.parent!==t.parent);
 const range=barRange(t),p=C.progress(t),critical=criticalEnabled&&mockCritical.critical.has(t.id),criticalClass=critical?' critical-driving':'';
 const bar=!range?'':t.ms&&!t.summary?`<div class="mock-diamond${criticalClass}" data-open="${esc(t.id)}" style="left:${range.left+cell/2-6.5}px"></div>`:`<div class="mock-bar${criticalClass}" data-open="${esc(t.id)}" style="${barStyle(range)}"><div class="done" style="width:${p}%"></div></div>`;
 return `<tr data-id="${esc(t.id)}" data-depth="${depth}" data-section="${esc(t.id.startsWith('parking-section-')?t.id:'')}" class="${zoneBreak?'parking-zone-start':''} ${isFinishing()?window.GPR_FINISHING.rowClass(t):''} ${t.summary?'summary':''} ${!t.parent?'root':''} ${reminder?'start-confirmation-row':''}">${nameCell(t,depth,reminder)}${percentCell(t)}${statusCell(t)}${showContractor?`<td class="contractor-column">${W.contractorValue(t,owner&&!historical)}</td>`:''}${W.quantityCell(t)}${durationCell(t)}<td class="dates"><span class="date-current"><b>Текущий</b><time>${fmt(t.start)} — ${fmt(t.finish)}</time></span><span class="date-base"><b>База</b><time>${bb[t.id]?fmt(bb[t.id].start)+' — '+fmt(bb[t.id].finish):'не задана'}</time></span></td>${shiftCell(t,bb[t.id])}${criticalEnabled?`<td class="critical-reserve ${critical?'is-critical':''}">${t.summary?'':esc(Critical.reserveLabel(mockCritical.reserve.get(t.id)))}</td>`:''}<td class="timeline" style="width:${width}px;--cell:${cell}px">${off}${todayLine}${bb[t.id]?band(bb[t.id],'mock-base'):''}${ps.has(t.id)?band(ps.get(t.id),'mock-prior'):''}${bar}</td></tr>`;}).join('');
 const mobileGantt=document.body.classList.contains('view-mobile-gantt');
 const nameWidth=mobileGantt?146:(+$('nameWidth').value||460);
 const detailWidth=mobileGantt?0:110+145+96+232+78+(criticalEnabled?76:0)+(W.quantity()?150:0)+(showContractor?180:0);
 work.innerHTML=`<table class="mock-table" style="width:${nameWidth+detailWidth+width}px"><colgroup><col style="width:${nameWidth}px"><col style="width:110px"><col style="width:145px">${showContractor?'<col style="width:180px">':''}${W.quantity()?'<col style="width:150px">':''}<col style="width:96px"><col style="width:232px"><col style="width:78px">${criticalEnabled?'<col style="width:76px">':''}<col style="width:${width}px"></colgroup><thead><tr><th>${sid==='mockup-block2'?'№ · ':''}Работа / группа</th><th>Готово</th><th>Статус</th>${showContractor?'<th>Подрядчик</th>':''}${W.quantity()?'<th>Выполнено / объём</th>':''}<th title="Длительность по календарю графика">Дней</th><th>Текущие сроки / база</th><th>Сдвиг</th>${criticalEnabled?'<th>Резерв пути</th>':''}<th class="timeline"><div class="mock-scale" style="width:${width}px">${months}${dayHead}${zoom==='day'?'':todayLine}</div></th></tr></thead><tbody>${body}</tbody></table>`;bindRows();work.scrollLeft=sl;work.scrollTop=st;scheduleLinks();}
let linkFrame=0;
function scheduleLinks(){
 if(linkFrame)cancelAnimationFrame(linkFrame);
 linkFrame=requestAnimationFrame(()=>{linkFrame=0;drawLinks();});
}
function drawLinks(){
 const work=$('workspace');work.querySelector('.mock-link-clip')?.remove();
 if(!shown||view!=='gantt'||!($('showLinks').checked||criticalToolbar.active()&&mockCritical?.links.size))return;
 const table=work.querySelector('.mock-table'),cell=table?.querySelector('tbody td.timeline');if(!cell)return;
 const tableRect=table.getBoundingClientRect(),cellRect=cell.getBoundingClientRect(),frame=window.GPR_MOCKUP_LINKS.frame(work.getBoundingClientRect(),tableRect,cellRect,work.scrollLeft,work.scrollTop,work.clientLeft,work.clientTop),origin={left:cellRect.left,top:tableRect.top};
 const nodes=new Map(Array.from(table.querySelectorAll('tr[data-id]')).map(row=>[row.dataset.id,row])),by=Object.fromEntries(shown.tasks.map(t=>[t.id,t]));
 const box=t=>{const bar=nodes.get(t.id)?.querySelector('.mock-bar,.mock-diamond');if(!bar)return null;return {...window.GPR_MOCKUP_LINKS.box(bar.getBoundingClientRect(),origin),startDay:C.time(C.date(t.start))/C.DAY,finishDay:C.time(C.date(t.finish))/C.DAY};};
 const boxes=new Map;for(const id of nodes.keys())boxes.set(id,box(by[id]));let paths='';
 for(const id of nodes.keys()){const t=by[id],target=boxes.get(id);if(!target)continue;for(const p of t.preds||[]){const source=boxes.get(p.id),critical=criticalToolbar.active()&&mockCritical?.links.has(Critical.edgeKey(p.id,id,p));if(!source||!$('showLinks').checked&&!critical)continue;
 const r=window.GPR_MOCKUP_LINKS.route(source,target,p.type,p.lag,{width:frame.width}),from=r.reversed?t:by[p.id],to=r.reversed?by[p.id]:t;
 paths+=`<path class="dependency${critical?' critical-driving':''}" data-from="${esc(from.id)}" data-to="${esc(to.id)}" data-from-side="${r.fromSide}" data-to-side="${r.toSide}" d="${r.d}" marker-end="url(#mockArrow)"><title>${esc(from.name)} → ${esc(to.name)} · ${r.type}</title></path>`;
 }}
 const clip=document.createElement('div');clip.className='mock-link-clip';Object.assign(clip.style,{left:frame.left+'px',top:frame.top+'px',width:frame.width+'px',height:frame.height+'px'});
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','mock-link-layer');svg.setAttribute('width',frame.width);svg.setAttribute('height',frame.height);svg.setAttribute('viewBox',`0 0 ${frame.width} ${frame.height}`);
 svg.innerHTML='<defs><marker id="mockArrow" viewBox="0 0 6 6" refX="6" refY="3" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto"><path class="arrowhead" d="M0,0L6,3L0,6z"/></marker></defs>'+paths;clip.appendChild(svg);work.appendChild(clip);
}
window.addEventListener('resize',scheduleLinks);

function renderComparison(rows){if(!prior){$('workspace').innerHTML='<div class="m-empty">Для выбранной даты сравнения нет сохранённого состояния. Самая ранняя редакция указана в сведениях о графике.</div>';return;}
 const diff=new Map(C.diff(shown,prior).map(t=>[t.id,t])),bb=baseBy();let body=rows.map(({t,depth})=>{const d=diff.get(t.id);return `<tr data-depth="${depth}" data-section="${esc(t.id.startsWith('parking-section-')?t.id:'')}" class="${isFinishing()?window.GPR_FINISHING.rowClass(t):''} ${t.summary?'summary':''} ${d.added?'added':''}">${nameCell(t,depth)}<td>${d.was?nf(C.progress(d.was))+'%':'Новая'}</td><td>${progressLabel(t)}</td><td class="${d.delta>0?'good':d.delta<0?'bad':''}">${d.delta===null?'—':signed(d.delta,' п.п.')}</td><td>${fmt(d.was?.finish)}</td><td>${fmt(t.finish)}</td>${d.was?shiftCell(d.was,bb[t.id]):'<td>—</td>'}${shiftCell(t,bb[t.id])}<td class="${d.shift>0?'bad':d.shift<0?'good':''}">${d.shift===null?'—':signed(d.shift,' дн.')}</td><td>${d.added?'Добавлена':d.linksChanged?'Изменены связи':!same(t,d.was)?'Изменена':'Без изменений'}</td></tr>`;}).join('');
 const picker=window.GPR_TASK_PICKER,match=picker.workSearch($('search').value,()=>picker.catalog(prior.tasks).numbers,t=>[t.name]);
 for(const d of diff.values())if(d.removed&&match(d.was)&&!$('groupFilter').value&&(!isLifts()||W.accepts(d.was)))body+=`<tr class="removed">${nameCell(d.was,0)}<td>${nf(C.progress(d.was))}%</td><td colspan="8">Удалена из текущего графика</td></tr>`;
 $('workspace').innerHTML=`<table class="mock-table compare-table"><thead><tr><th>Работа / группа</th><th>Было</th><th>Стало</th><th>Прирост</th><th>Окончание было</th><th>Окончание стало</th><th>Отклонение к базе на ${fmt($('compareDate').value)}</th><th>Отклонение к базе на ${fmt($('reportDate').value)}</th><th>Изменение срока за период</th><th>Изменение</th></tr></thead><tbody>${body}</tbody></table>`;bindRows();}
const inlineEdits=new window.GPR_INLINE_EDITS($('workspace'),{
 identify:input=>input.dataset?.contractor?{id:input.dataset.contractor,field:'contractor'}:input.dataset?.status?{id:input.dataset.status,field:'status'}:input.dataset?.percent||input.dataset?.duration?{id:input.dataset.percent||input.dataset.duration,field:input.dataset.percent?'percent':'duration'}:null,
 read:({id,field})=>{
  const task=live?.tasks.find(t=>t.id===id);
  if(!task)return '';
  if(field==='status')return task.status||'';
  if(field==='contractor')return task.contractor||'';
  return field==='percent'?window.GPR_CUTS.displayProgress(C.progress(task)):task.dur==null?'':Math.ceil(task.dur);
 },
 save:async ({id,field},value)=>{
  if(dirty)throw Error('Сначала сохраните карточку.');
  if(!owner||historical)throw Error('Работа недоступна для редактирования.');
  if(busy)throw Error('Дождитесь сохранения карточки.');
  const next=C.copy(live),task=next.tasks.find(t=>t.id===id),n=Number(value);
  if(!task||task.summary)throw Error('Работа не найдена.');
  if(field==='contractor'){
   task.contractor=value.trim();
  }else if(field==='status'){
   window.GPR_CUTS.setTaskStatus(task,value,C.progress(task));
  }else if(field==='duration'){
   if(task.ms||task.actualFinish&&!keepPlanDates())throw Error('Длительность работы недоступна для правки.');
   if(!Number.isInteger(n)||n<=0)throw Error('Введите целое число дней от 1.');
   if(!task.start)throw Error('Укажите начало работы в карточке.');
   if(n===Math.ceil(task.dur))return;
   task.dur=n;
   task.workMinutes=workMinutes(n);
   task.finish=C.addWork(task.start,task.workMinutes,next.settings.calendars[task.calendar||next.settings.defaultCalendar]);
   C.cascade(live,next,id);
  }else{
   if(!Number.isFinite(n)||n<0||n>100)throw Error('Введите процент от 0 до 100.');
   if(task.actualFinish&&n<100){
    if(!confirm('Снизить готовность и снять фактическое окончание? Объёмы по дням сохранятся.'))throw Error('Изменение отменено.');
    task.correctedActualFinish=task.actualFinish;task.actualFinish=null;
   }
   window.GPR_CUTS.setManualProgress(task,n);
  }
  await commit(next,'Изменения в таблице сохранены',{inline:true});
 },
 render
});
function bindRows(){document.querySelectorAll('[data-entry-add]').forEach(el=>el.onclick=e=>{e.stopPropagation();addTask(el.dataset.entryAdd);});inlineEdits.paint();document.querySelectorAll('[data-open]').forEach(el=>el.onclick=e=>{if(e.target.closest('[data-collapse],[data-entry-add],[data-batch-task],[data-confirm-start]'))return;openEditor(el.dataset.open);});document.querySelectorAll('[data-collapse]').forEach(el=>el.onclick=e=>{e.stopPropagation();collapsed.has(el.dataset.collapse)?collapsed.delete(el.dataset.collapse):collapsed.add(el.dataset.collapse);render();});}
function closeEditor(force=false){if(dirty&&!force&&!confirm('Закрыть карточку без сохранения?'))return false;$('drawer').classList.remove('open');draft=null;dirty=false;return true;}
function option(id,label,current){return`<option value="${esc(id)}"${id===current?' selected':''}>${esc(label)}</option>`;}
function field(label,id,value,type='text',disabled=false){return`<div class="f"><label for="${id}">${label}</label><input id="${id}" type="${type}" value="${esc(value??'')}" ${disabled?'disabled':''} ${type==='number'?(id==='taskDuration'?'step="1"':'step="any"'):''}></div>`;}
function openEditor(id){if(inlineEdits.hasPending())return inlineEdits.flush().then(()=>openEditor(id));if(busy)return;if(dirty&&!confirm('Закрыть несохранённые изменения?'))return;const t=shown.tasks.find(t=>t.id===id);if(!t){error(Error('Эта работа отсутствует в выбранном состоянии.'));return;}draft=C.copy(t);dirty=false;editor();$('drawer').classList.add('open');}
function parkingParent(t){const seen=new Set;let p=shown.tasks.find(x=>x.id===t.parent);while(p&&!seen.has(p.id)){seen.add(p.id);if(p.parent==='parking-root')return p;p=shown.tasks.find(x=>x.id===p.parent);}return null;}
function parkingFields(t,ro){const parent=shown.tasks.find(x=>x.id===t.parent),section=t.section||parkingParent(t)?.name||'',zone=t.zone||(parent?.parent&&parent.parent!=='parking-root'?parent.name:'');return `<div class="sect">Расположение в паркинге</div>${field('Раздел (по родительской группе)','parkingSection',section,'text',true)}<div class="g2">${field('Захватка / зона','parkingZone',zone,'text',ro)}${field('Этаж / номер','parkingFloor',t.floor,'text',ro)}</div>${field('Ресурс / установка','parkingResource',t.resourceName,'text',ro)}<p class="drawer-note">Название работы вводите отдельно от захватки. Расположение выводится подписью под работой и попадает в печать.</p>`;}
function readParkingFields(t){if(!parkingParent(t))throw Error('Выберите раздел паркинга или группу внутри раздела.');t.section=parkingParent(t).name;t.zone=$('parkingZone').value.trim();t.floor=$('parkingFloor').value.trim();t.resourceName=$('parkingResource').value.trim();}
function entryKeys(){return isCombined()?window.GPR_COMBINED.keys:isFinishing()?['building','block','floor','category']:isLifts()?['building']:isParking()?['section','zone','floor']:['zone'];}
function inheritEntry(t,source=null){const inherited=E.inherit(shown.tasks,t.parent,entryKeys());for(const k of entryKeys())t[k]=source?.[k]??inherited[k]??'';if(isParking()){const parent=shown.tasks.find(x=>x.id===t.parent);t.section=parkingParent(t)?.name||'';if(parent?.parent&&parent.parent!=='parking-root')t.zone=parent.name;}if(isLifts()){const chain=E.lineage(shown.tasks,t.parent);t.building=chain.find(x=>x.parent&&!shown.tasks.find(y=>y.id===x.parent)?.parent)?.building||chain.find(x=>x.building)?.building||inherited.building||'';}}
function entryPosition(t,ro){const next=E.next(shown.tasks,t);return `<div class="f"><label for="entryBefore">Разместить перед</label><select id="entryBefore" ${ro?'disabled':''}>${E.siblings(shown.tasks,t).map(x=>option(x.id,(x.summary?'Раздел: ':'')+x.name,next)).join('')}${option('','В конце выбранного раздела',next)}</select><small class="entry-placement-note">Позиция внутри структуры графика. В режиме списка работы могут сортироваться по датам.</small></div>`;}
function editor(){const t=draft,drawer=$('drawer'),scroll=drawer.dataset.task===t.id?drawer.querySelector('.db')?.scrollTop:0;
 const predStatus=dirty&&drawer.dataset.task===t.id&&$('predDirty')?.textContent?'Есть несохранённые изменения':'';
 drawer.dataset.task=t.id;
 const ro=!owner||historical,dis=ro?'disabled':'',bb=baseBy()[t.id],original=live.tasks.find(z=>z.id===t.id),exists=!!original;
 const parents=E.parents(shown.tasks,t.id),parentOpts=`<option value="">${t.summary?'Верхний уровень':'Выберите раздел'}</option>`+parents.map(x=>option(x.id,E.path(shown.tasks,x.id),t.parent)).join('');
 $('drawer').innerHTML=`<div class="dh"><h2>${exists?'№ '+(window.GPR_TASK_PICKER.catalog(shown.tasks).numbers.get(t.id)||''):'Новая запись'} ${esc(t.name)}</h2><button class="x" id="closeEditor" aria-label="Закрыть">✕</button></div><div class="db">${E.panel(E.path(shown.tasks,t.parent),esc)}${exists&&t.summary&&!ro?`<button type="button" class="btn entry-form-add" id="entryAddChild">+ Работа в этом разделе</button>`:''}
 <div class="stats"><div><span>Готовность</span>${progressLabel(t)}</div><div><span>Базовое окончание</span>${fmt(bb?.finish)}</div><div><span>Начало</span>${fmt(t.start)}</div><div><span>Окончание</span>${fmt(t.finish)}</div></div>
 ${exists&&!t.summary?E.baselineButton(!!t.finish&&!busy,{start:bb?.start,finish:bb?.finish,readOnly:ro}):''}<div class="sect">Работа и группа</div>${field('Название','taskName',t.name,'text',ro)}<div class="g2"><div class="f"><label for="taskParent">Раздел / расположение</label>${!ro&&parents.length>12?'<input type="search" id="entryGroupSearch" aria-label="Поиск раздела" placeholder="Найти здание, блок, этаж или раздел">':''}<select id="taskParent" ${dis}>${parentOpts}</select></div><div class="f"><label>Тип записи</label><select id="taskKind" ${dis||exists?'disabled':''}>${option('work','Работа',!t.summary&&!t.ms?'work':'')}${option('milestone','Веха',t.ms?'milestone':'')}${option('group','Группа',t.summary?'group':'')}</select></div></div>
 ${entryPosition(t,ro)}${isCombined()?window.GPR_COMBINED.fields(t,ro):''}${isParking()&&!t.summary?parkingFields(t,ro):isLifts()?field('Здание (по разделу)','entryBuilding',t.building,'text',ro||!t.summary):!isCombined()&&!isFinishing()&&!t.summary?field('Зона / расположение','entryZone',t.zone,'text',ro):''}${field('Подрядчик','taskContractor',t.contractor,'text',ro)}${isFinishing()?finishingFields(t,ro):!t.summary?`<label class="chk"><input type="checkbox" id="volumeProgress" ${t.progressMode==='volume'?'checked':''} ${ro?'disabled':''}> Считать готовность по объёму и дневному факту</label>`:''}
 ${!t.summary?`<div class="sect">Сроки и выполнение</div><div class="g2">${field('Начало (текущий план)','taskStart',C.date(t.start),'date',ro||!!t.actualStart&&!keepPlanDates()&&!t.startFixed)}${field(isExcel()?'Длительность, календарных дней':'Длительность, рабочих дней','taskDuration',t.dur==null?'':Math.ceil(t.dur),'number',ro||t.ms)}</div><label class="chk"><input type="checkbox" id="taskStartFixed" ${t.startFixed?'checked':''} ${dis}> Зафиксировать дату начала</label><p class="drawer-note" id="taskStartConflict" role="status" hidden></p><p class="drawer-note">${isExcel()?'Календарь Excel: календарные дни, сутки = 24 часа; длительности показаны с округлением вверх до целых дней; исходные даты сохранены.':'Календарь MPP: 20 рабочих часов в дне, все дни недели рабочие; новогодние исключения учтены.'} ${keepPlanDates()?'Фактические даты учитываются отдельно и не заменяют план.':'Начавшаяся работа сохраняет фактическое начало.'} Даты исходника при открытии не пересчитываются.</p><div class="g2">${field('Факт начала','taskActualStart',t.actualStart?C.date(t.actualStart):'','date',ro)}${field('Факт окончания','taskActualFinish',t.actualFinish?C.date(t.actualFinish):'','date',ro)}</div>
 <div class="sect">Предшественники</div><div class="pred-dirty" id="predDirty" role="status">${predStatus}</div><p class="drawer-note">ОН — окончание → начало; НН — начало → начало; ОО — окончание → окончание; НО — начало → окончание. Лаг — ${isExcel()?'календарные дни Excel':'рабочие дни MPP'}, допускается отрицательный.</p><div id="predecessors">${(t.preds||[]).map((p,i)=>predRow(p,i,ro)).join('')}</div><p class="drawer-note" id="noPredecessors" role="status" ${t.preds?.length?'hidden':''}>Предшественников нет. Начало задаётся в поле «Начало (текущий план)».</p>${ro?'':'<button class="btn" id="addPred" type="button">+ Связь</button>'}
 <div class="g2">${field('Готовность, % (пусто = 0)','taskPercent',C.progress(t),'number',ro||t.vol>0&&t.progressMode!=='percent')}<div class="f"><label for="taskStatus">Статус</label><select id="taskStatus" ${dis}>${window.GPR_CUTS.statusOptions(t,W.asOf())}</select></div></div>
 <div class="g2">${field('Общий объём','taskVolume',t.vol,'number',ro)}${field('Единица объёма','taskUnit',t.unit,'text',ro)}</div>${field('Выполнено до дневного учёта','taskOpening',t.open||0,'number',ro)}
 <div class="sect">Ресурсы и выработка</div>${isParking()?'':field('Название ресурса','taskResourceName',t.resourceName,'text',ro)}<div class="g3">${field('Рабочих','taskPeople',t.people,'number',ro)}${field('Выработка на человека в день','taskRate',t.personRate,'number',ro)}${field('Нужный объём в день','taskDaily',t.dur>0&&t.vol?nf(t.vol/t.dur):'—','text',true)}</div>${ro?'':'<button class="btn" id="applyRate" type="button">Рассчитать длительность</button>'}

 <div class="sect">Факт по дням</div><p class="drawer-note">Запись содержит прирост объёма за день и численность. Повторная запись на ту же дату заменяет дневные значения. Сначала нажмите «Внести в карточку», затем сохраните карточку.</p><div class="facts">${Object.entries(t.facts||{}).sort().map(([d,v])=>`<table><tr><td>${fmt(d)}</td><td>${nf(v)} ${esc(t.unit)}</td><td>${t.peopleFacts?.[d]??'—'} чел.</td><td>${ro?'':`<button type="button" class="x" data-remove-fact="${esc(d)}">×</button>`}</td></tr></table>`).join('')||'<div class="note-ro" style="padding:10px">Дневной факт пока не внесён.</div>'}</div>${ro?'':`<div class="mock-factadd" style="margin-top:10px"><input id="factDate" type="date" value="${today}" aria-label="Дата факта"><input id="factQuantity" type="number" step="any" placeholder="Объём" aria-label="Дневной объём"><input id="factPeople" type="number" min="0" placeholder="Людей" aria-label="Людей за день"></div><button class="btn" id="putFact" type="button" style="margin-top:8px">Внести в карточку</button>`}`:''}
 <div class="sect">Комментарий</div><div class="f"><textarea id="taskNote" rows="4" ${dis}>${esc(t.note)}</textarea></div>${!ro&&exists?'<button class="btn" id="deleteTask" type="button" style="color:var(--red)">Удалить запись</button>':''}</div>${ro?'':`<div class="df"><button class="btn dark" id="saveTask">Сохранить изменения</button><button class="btn" id="cancelTask">Отмена</button><span class="dirty">${dirty?'Есть несохранённые изменения':''}</span></div>`}`;
 drawer.querySelector('.db').scrollTop=scroll||0;
 $('closeEditor').onclick=()=>closeEditor();refreshFixedStartWarning();if(ro)return;if(!exists)$('taskKind').onchange=()=>{const nextKind=$('taskKind').value;$('taskKind').value=draft.summary?'group':draft.ms?'milestone':'work';readEditor(true);draft.summary=nextKind==='group';draft.ms=nextKind==='milestone';if(draft.ms){draft.dur=0;draft.workMinutes=0;draft.finish=draft.start;}else if(!draft.summary&&draft.dur===0){draft.dur=1;draft.workMinutes=live.settings.minutesPerDay;draft.finish=C.addWork(draft.start,draft.workMinutes,live.settings.calendars[draft.calendar]);}dirty=true;editor();};
 $('drawer').querySelectorAll('input,select,textarea').forEach(el=>{if(el.id!=='entryGroupSearch'&&!el.closest('[data-pred],[data-task-baseline-fields]'))el.oninput=()=>{dirty=true;if(['taskStartFixed','taskStart','taskDuration'].includes(el.id))refreshFixedStartWarning(true);};});if($('entryGroupSearch'))$('entryGroupSearch').oninput=()=>E.filterOptions($('taskParent'),$('entryGroupSearch').value);$('taskParent').onchange=()=>{try{readEditor(true);inheritEntry(draft);draft.order=E.position(shown.tasks,draft);dirty=true;editor();}catch(e){error(e);}};if($('entryAddChild'))$('entryAddChild').onclick=()=>addTask(t.id);if($('task-category'))$('task-category').setAttribute('list','entryCategories');if($('taskBaseline'))$('taskBaseline').onclick=()=>fixTaskBaseline().catch(error);if($('taskBaselineDates'))$('taskBaselineDates').onclick=()=>fixTaskBaseline(true).catch(error);$('cancelTask').onclick=()=>closeEditor();$('saveTask').onclick=()=>saveEditor().catch(error);
 if(!t.summary){
 const volumeProgress=$('volumeProgress'),ready=$('taskPercent'),status=$('taskStatus');
 const syncStatus=()=>{
  const percent=Number(ready.value);
  if(!Number.isFinite(percent)||percent<0||percent>100)return;
  const pending={status:status.value};
  window.GPR_CUTS.syncTaskCompletion(pending,percent);
  status.value=pending.status;
 };
 ready.oninput=()=>{dirty=true;syncStatus();};
 status.onchange=()=>{
  if(status.value==='completed'){
   ready.value='100';
   ready.disabled=false;
   if(volumeProgress)volumeProgress.checked=false;
  }else if(status.value&&Number(ready.value)===100){
   status.value='completed';
   error(Error('Сначала укажите готовность ниже 100%.'));
   return;
  }
  dirty=true;
 };
 if(volumeProgress)volumeProgress.onchange=()=>{
  const vol=Number($('taskVolume').value);
  ready.disabled=volumeProgress.checked&&vol>0;
  if(ready.disabled){
   ready.value=window.GPR_CUTS.displayProgress(C.progress({...draft,vol,open:Number($('taskOpening').value),status:'',progressMode:'volume'}));
   syncStatus();
  }
  dirty=true;
 };
 const markPredDirty=()=>{refreshFixedStartWarning(true);
  dirty=true;
  const message='Есть несохранённые изменения';
  $('predDirty').textContent=message;
  $('drawer').querySelector('.dirty').textContent=message;
 };
 window.GPR_TASK_PICKER.bind($('predecessors'),shown.tasks,t.id,markPredDirty);$('addPred').onclick=()=>{
  const host=$('predecessors'),picker=window.GPR_TASK_PICKER;
  if(!picker.catalog(shown.tasks).rows.some(other=>other.id!==t.id))return;
  host.insertAdjacentHTML('beforeend',predRow({id:'',type:'ОН',lag:0},host.children.length,false));
  const row=host.lastElementChild;
  picker.bind(row,shown.tasks,t.id,markPredDirty);
  $('noPredecessors').hidden=true;
  markPredDirty();
  row.querySelector('.predSearch').focus({preventScroll:true});
 };$('predecessors').onclick=e=>{
  const button=e.target.closest('[data-remove-pred]');
  if(!button)return;
  button.closest('[data-pred]').remove();
  const empty=!$('predecessors').querySelector('[data-pred]');
  $('noPredecessors').hidden=!empty;
  markPredDirty();
  $('addPred').focus({preventScroll:true});
 };
 $('putFact').onclick=()=>{try{readEditor();const day=$('factDate').value,q=$('factQuantity').value,n=$('factPeople').value;if(!day||q===''||+q<0||!Number.isFinite(+q)||n!==''&&(!Number.isInteger(+n)||+n<0))throw Error('Укажите дату, объём ≥ 0 и целое число людей.');draft.facts={...draft.facts,[day]:+q};if(n!=='')draft.peopleFacts={...draft.peopleFacts,[day]:+n};dirty=true;editor();}catch(e){error(e);}};
 document.querySelectorAll('[data-remove-fact]').forEach(b=>b.onclick=()=>{readEditor();delete draft.facts[b.dataset.removeFact];if(draft.peopleFacts)delete draft.peopleFacts[b.dataset.removeFact];dirty=true;editor();});
 $('applyRate').onclick=()=>{try{readEditor();if(!(draft.vol>0&&draft.people>0&&draft.personRate>0))throw Error('Укажите объём, численность и выработку на человека.');draft.dur=Math.ceil(draft.vol/(draft.people*draft.personRate));draft.workMinutes=workMinutes(draft.dur);draft.finish=C.addWork(draft.start,draft.workMinutes,live.settings.calendars[draft.calendar]);dirty=true;editor();}catch(e){error(e);}};
 }if($('deleteTask'))$('deleteTask').onclick=()=>deleteEditor().catch(error);
}
function predRow(p,i,ro){const dis=ro?'disabled':'';return`<div class="predrow" data-pred="${i}"><div class="pred-picker"><input class="predSearch" type="search" placeholder="Название, раздел или номера через ;" aria-label="Поиск предшественника" ${dis}><select class="predId" aria-label="Предшественник" ${dis}>${window.GPR_TASK_PICKER.options(shown.tasks,draft.id,p.id).html}</select><small class="pred-search-count">По порядку графика · номер, работа и раздел</small></div><select class="predType" aria-label="Тип связи" ${dis}>${['ОН','НН','ОО','НО'].map(x=>option(x,x,p.type)).join('')}</select><input class="predLag" type="number" step="any" aria-label="Лаг, рабочих дней" value="${p.lag}" ${dis}>${ro?'':`<button type="button" class="btn pred-remove" data-remove-pred="${i}">Удалить связь</button>`}</div>`;}

function refreshFixedStartWarning(editing=false){
 const warning=$('taskStartConflict');
 if(!warning)return;
 const checkbox=$('taskStartFixed'),startInput=$('taskStart');
 if(editing)startInput.disabled=!!draft.actualStart&&!keepPlanDates()&&!checkbox.checked;
 const preds=[...$('predecessors').querySelectorAll('[data-pred]')].map(row=>({
  id:row.querySelector('.predId').value,type:row.querySelector('.predType').value,lag:+row.querySelector('.predLag').value
 })).filter(link=>link.id);
 const enteredDuration=$('taskDuration').value;
 const minutes=!editing||enteredDuration===''||+enteredDuration===Math.ceil(draft.dur)?draft.workMinutes:workMinutes(+enteredDuration);
 const by=Object.fromEntries(shown.tasks.map(task=>[task.id,task]));
 const current={...draft,startFixed:checkbox.checked,start:withDate(startInput.value,draft.start),workMinutes:minutes,preds};
 const required=C.fixedStartConflict(current,by,shown.settings);
 warning.hidden=!required;
 warning.textContent=required?'Фиксированная дата конфликтует со связями. Начало по связям: '+fmt(required)+'.':'';
}
function withDate(day,original){return day?day+'T'+(original?.split('T')[1]||'08:00:00'):null;}
function readEditor(changingParent=false){const t=draft,v=id=>$(id)?.value;t.name=v('taskName').trim();if(!t.name&&!changingParent)throw Error('Укажите название.');t.parent=v('taskParent')||null;t.contractor=v('taskContractor').trim();t.note=v('taskNote')||'';if(!live.tasks.some(x=>x.id===t.id)){t.summary=v('taskKind')==='group';t.ms=v('taskKind')==='milestone';}
 if(!t.summary){const oldDuration=t.dur,enteredDuration=v('taskDuration')===''&&allowsUnscheduled()?null:+v('taskDuration');if(!t.ms&&enteredDuration!==null&&!Number.isInteger(enteredDuration))throw Error('Длительность — целое число дней.');t.dur=t.ms?0:enteredDuration===Math.ceil(oldDuration)?oldDuration:enteredDuration;if(t.dur!==null&&(!Number.isFinite(t.dur)||t.dur<0||!t.ms&&t.dur===0))throw Error('Длительность работы должна быть больше нуля.');t.workMinutes=workMinutes(t.dur);
 const oldStart=t.start,oldActualStart=t.actualStart;if($('taskStartFixed')?.checked)t.startFixed=true;else delete t.startFixed;t.actualStart=withDate(v('taskActualStart'),t.actualStart||t.start);t.actualFinish=withDate(v('taskActualFinish'),t.actualFinish||t.finish);t.start=(!t.startFixed&&!keepPlanDates()&&t.actualStart!==oldActualStart&&t.actualStart)||withDate(v('taskStart'),t.start);if(t.startFixed&&!t.start&&!changingParent)throw Error('Укажите фиксированную дату начала.');if(!t.start&&!allowsUnscheduled())throw Error('Укажите начало.');if(allowsUnscheduled()&&!!t.start!==(t.dur!==null))throw Error('Задайте начало и длительность вместе либо оставьте оба поля пустыми.');if(t.actualFinish&&(!t.actualStart||C.time(t.actualFinish)<C.time(t.actualStart)))throw Error('Для фактического окончания укажите корректное фактическое начало.');if(t.start&&(t.start!==oldStart||t.dur!==oldDuration))t.finish=C.addWork(t.start,t.workMinutes,live.settings.calendars[t.calendar]);if(t.actualFinish&&!keepPlanDates())t.finish=t.actualFinish;if(!t.start)t.finish=null;
 t.status=v('taskStatus')||'';t.percent=+v('taskPercent');{t.progressKnown=true;t.progressMode=$('volumeProgress')?.checked?'volume':'percent';for(const k of ['building','block','floor','category','room','roomName'])if($('task-'+k))t[k]=v('task-'+k).trim();}t.vol=v('taskVolume')===''?null:+v('taskVolume');t.unit=v('taskUnit').trim();t.open=+v('taskOpening')||0;if(v('taskResourceName')!==undefined)t.resourceName=v('taskResourceName').trim();t.people=v('taskPeople')===''?null:+v('taskPeople');t.personRate=v('taskRate')===''?null:+v('taskRate');if(t.vol!==null&&(!Number.isFinite(t.vol)||t.vol<0)||t.open<0||t.people!==null&&(!Number.isInteger(t.people)||t.people<0)||t.personRate!==null&&t.personRate<0)throw Error('Проверьте объём, выполненное, людей и выработку.');if(t.actualFinish&&!t.vol)t.percent=100;
 if(t.vol>0&&t.progressMode!=='percent')t.percent=C.progress({...t,status:''});
 if(t.progressMode==='percent'&&Number.isFinite(t.percent)&&t.percent>=0&&t.percent<=100){
  window.GPR_CUTS.setManualProgress(t,t.percent);
 }else window.GPR_CUTS.syncTaskCompletion(t,t.percent);
 t.preds=Array.from(document.querySelectorAll('[data-pred]')).map(el=>({id:el.querySelector('.predId').value,type:el.querySelector('.predType').value,lag:+el.querySelector('.predLag').value}));if(!changingParent&&t.preds.some(p=>!p.id))throw Error('Выберите предшественника или удалите пустую связь.');if(new Set(t.preds.map(p=>p.id+'|'+p.type+'|'+p.lag)).size!==t.preds.length)throw Error('Одна и та же связь указана несколько раз.');}
 if(!changingParent){const parent=shown.tasks.find(x=>x.id===t.parent);if(!t.summary&&!live.tasks.some(x=>x.id===t.id&&x.parent===t.parent)&&shown.tasks.some(x=>x.summary&&!x.hidden)&&(!parent||!parent.parent&&shown.tasks.some(x=>x.summary&&x.parent===parent.id&&!x.hidden)))throw Error('Выберите раздел / расположение для работы.');for(const k of ['building','block','floor','category','room','roomName'])if($('task-'+k))t[k]=v('task-'+k).trim();if(isParking()&&!t.summary)readParkingFields(t);if($('entryZone'))t.zone=v('entryZone').trim();if($('entryBuilding'))t.building=v('entryBuilding').trim();if(isLifts()&&t.summary&&shown.tasks.find(x=>x.id===t.parent)?.parent==null)t.building=t.name;if($('entryBefore'))E.place(shown.tasks,t,v('entryBefore'));}if(isCombined())window.GPR_COMBINED.read(t,document,!changingParent);return t;}
async function commit(next,label,{inline=false,recordUndo=true}={}){if(!owner||historical)throw Error('Доступ только на просмотр.');if(busy)throw Error('Дождитесь сохранения.');Core.rollup(next,today);C.validate(next);const oldTasks=new Map(live.tasks.map(t=>[t.id,t])),newTasks=new Map(next.tasks.map(t=>[t.id,t])),changes=[];for(const[id,t]of newTasks)if(!same(t,oldTasks.get(id)))changes.push({kind:'task',id,version:versions.get('task/'+id)||null,data:t});for(const[id]of oldTasks)if(!newTasks.has(id))changes.push({kind:'task',id,version:versions.get('task/'+id),op:'delete'});if(!changes.length)return;
 busy=true;setAccess();
 try{
  const result=await response(client.rpc('gpr_mockup_save',{p_schedule:sid,p_revision:revision,p_changes:changes,p_baseline_name:null}));
  if(recordUndo){
   const step=changes.map(({id})=>({id,before:oldTasks.get(id),after:newTasks.get(id)}));
   taskBatch.record(label||'Правка графика',async()=>{
    const next=C.copy(live),by=new Map(next.tasks.map(t=>[t.id,t]));
    for(const {id,before,after} of step){
     if(!window.GPR_TASK_BATCH.sameData(by.get(id),after))throw Error('Работа изменена после этого действия. Обновите график перед отменой.');
     if(before)by.set(id,C.copy(before));else by.delete(id);
    }
    next.tasks=[...by.values()];
    await commit(next,'Действие отменено',{recordUndo:false});
   });
  }
  if(inline){
   revision=result.revision;
   const rows=await paginate(()=>client.from('gpr_items').select('id,data,version').eq('schedule_id',sid).eq('kind','task').order('id'));
   const state={...live,tasks:rows.map(r=>r.data)};
   C.validate(state);
   for(const row of rows)versions.set('task/'+row.id,row.version);
   live=state;shown=C.copy(state);C.rollup(shown);cuts.cache.clear();
  }else{
   dirty=false;await load({duringSave:true});
  }
 }finally{busy=false;setAccess();}
 $('saveStatus').textContent=label||'Сохранено';
}
async function fixTaskBaseline(manual=false){
 if(!owner||historical||busy)return;
 if(dirty)throw Error('Сначала сохраните изменения карточки.');
 const t=live.tasks.find(x=>x.id===draft.id);
 if(!t||t.summary)throw Error('Сначала сохраните отдельную работу.');
 const button=$('taskBaseline'),datesButton=$('taskBaselineDates'),wasDisabled=button.disabled;
 busy=true;button.disabled=datesButton.disabled=true;setAccess();
 try{
  const opts={schedule:sid,baseline:$('baselineSelect').value||'baseline-current',baselineVersion:baseVersion};
  if(manual)await E.saveBaselineDates(client,{...opts,task:t,start:$('taskBaseStart').value,finish:$('taskBaseFinish').value,mockup:true});
  else await E.fixBaseline(client,{...opts,task:t.id,taskVersion:versions.get('task/'+t.id),start:t.start,finish:t.finish});
  const reopen=draft?.id===t.id;
  busy=false;closeEditor(true);await load();render();if(reopen)openEditor(t.id);
 }finally{
  busy=false;setAccess();
  if(button.isConnected){button.disabled=wasDisabled;datesButton.disabled=false;}
 }
 $('saveStatus').textContent='Базовые даты работы сохранены';
}
async function saveEditor(){
 readEditor();
 const next=C.copy(live),index=next.tasks.findIndex(t=>t.id===draft.id),old=next.tasks[index];
 const recalculate=!same(old?.preds,draft.preds)||old?.startFixed&&!draft.startFixed;
 const task=C.copy(draft);
 if(index<0)next.tasks.push(task);
 else next.tasks[index]=task;
 C.cascade(live,next,task.id,recalculate);
 await commit(next,'Изменения и состояние графика сохранены');
}
async function deleteEditor(){readEditor();if(live.tasks.some(t=>t.parent===draft.id))throw Error('Сначала перенесите или удалите вложенные записи.');if(!confirm('Удалить запись и связи с ней? Состояние до удаления останется в истории.'))return;const next=C.copy(live);next.tasks=next.tasks.filter(t=>t.id!==draft.id);for(const t of next.tasks)t.preds=(t.preds||[]).filter(p=>p.id!==draft.id);C.rollup(next);await commit(next,'Запись удалена; история сохранена');}
function addTask(sourceId=null){if(!owner||historical||busy)return;if(dirty&&!confirm('Закрыть несохранённые изменения?'))return;const source=typeof sourceId==='string'?live.tasks.find(t=>t.id===sourceId):null,max=Math.max(0,...live.tasks.map(t=>Number(t.num)).filter(Number.isFinite)),root=live.tasks.find(t=>!t.parent)?.id||null;
 let parent=source?(source.summary?source.id:source.parent):$('groupFilter').value||root;
 if(!source&&isCombined()){const ds=W.selection('combined-direction');if(ds.length===1)parent=live.tasks.find(t=>t.summary&&t.parent===root&&t.direction===ds[0])?.id||parent;}
 if(!source&&isLifts()){const lift=W.selection('liftGroups'),buildings=W.selection('buildings');if(lift.length===1)parent=lift[0];else if(buildings.length===1)parent=live.tasks.find(t=>t.summary&&t.parent===root&&t.building===buildings[0])?.id||parent;}
 if(!source&&isFinishing()){const selected=Object.fromEntries(['building','block','floor'].map(k=>[k,$('fin-'+k)?.value||''])),matches=live.tasks.filter(t=>t.summary&&!t.hidden&&Object.entries(selected).every(([k,v])=>v&&v!=='__empty'?String(t[k])===v:!t[k]));if(Object.values(selected).some(Boolean)&&matches.length===1)parent=matches[0].id;}
 const range=calendarPeriod(),start=range&&(today<range.a||today>range.b)?range.a:today;draft={id:'mock-'+crypto.randomUUID(),num:max+1,name:'',stage:source?.stage||live.stages[0]?.id||'mockup',parent,summary:false,ms:false,start:start+(isExcel()?'T00:00:00':'T08:00:00'),dur:1,workMinutes:workMinutes(1),calendar:source?.calendar||live.settings.defaultCalendar,percent:0,progressKnown:true,progressMode:'percent',preds:[],order:max+1,unit:'',vol:null,open:0,facts:{},peopleFacts:{},note:'',type:'Работы',contractor:''};
 if(isParking()&&!parkingParent(draft))draft.parent=live.tasks.find(t=>t.summary&&t.parent===root&&!t.hidden)?.id||parent;inheritEntry(draft,source&&!source.summary?source:null);
 if(source&&!source.summary){draft.contractor=source.contractor||'';draft.unit=source.unit||'';draft.type=source.type||'Работы';}else if(isFinishing()){for(const k of ['category','contractor','type']){const v=$('fin-'+k)?.value;if(v&&v!=='__empty')draft[k]=v;}}
 const next=source&&!source.summary?E.next(live.tasks,source):'';draft.order=E.position(live.tasks,draft,next);draft.finish=C.addWork(draft.start,draft.workMinutes,live.settings.calendars[draft.calendar]);dirty=true;editor();$('drawer').classList.add('open');$('taskName').focus();}
$('addTask').onclick=()=>addTask();
$('addBaseline').onclick=async()=>{try{if(busy||dirty)throw Error('Сначала сохраните или закройте карточку.');const name=prompt('Заменить базовый план текущими сроками графика. Название плана','Базовый план · '+fmt(today));if(!name?.trim())return;busy=true;setAccess();await response(client.rpc('gpr_mockup_save',{p_schedule:sid,p_revision:revision,p_changes:[],p_baseline_name:name.trim()}));busy=false;await load();$('saveStatus').textContent='Базовый план обновлён';}catch(e){busy=false;setAccess();error(e);}};
function liftPrintName(t){return isLifts()&&!t.summary&&!t.ms?t.name.replace(/\s+(?:Ресторан\s+2\s+единицы|Парнас\s+МГЛ\s+Л5Л6)\s*$/iu,''):t.name;}
function printZone(t){if(isFinishing())return [({'ГК':'Главный корпус','ГЛ':'Грязелечебница','РБЗ':'Ресторан'}[t.building]||t.building),t.block?'Блок '+t.block:'',t.floor==='-1'?'Подвал':t.floor?'Этаж '+t.floor:'',t.room,t.roomName].filter(Boolean).join(' · ');if(isParking())return ['Многоуровневый паркинг',t.zone,t.floor?'Этаж / № '+t.floor:''].filter(Boolean).join(' · ');return locationLabel(t);}
function selectionMetricRows(){const bb=baseBy(),saved=collapsed;let rows;try{collapsed=new Set;rows=treeRows(true,false,true).map(({t})=>({...t,baseStart:bb[t.id]?.start,baseFinish:bb[t.id]?.finish,progress:C.progress(t),milestone:t.ms}));}finally{collapsed=saved;}return rows;}
function renderSelectionMetrics(){W.renderMetrics(selectionMetricRows(),{id:sid,asOf:W.asOf(),getHistory:d=>cuts.state(d)});}
function printFloor(t){return String(t.floor)==='-1'?'Подвал':t.floor?'Этаж '+t.floor:'';}
function printSection(t,includeFloor=true){if(isFinishing())return [({'ГК':'Главный корпус','ГЛ':'Грязелечебница','РБЗ':'Ресторан'}[t.building]||t.building),t.block?'Блок '+t.block:'',includeFloor?printFloor(t):''].filter(Boolean).join(' · ');if(isLifts())return t.building||'';if(isParking())return t.section||'';return '';}
function criticalPrintContext(t){
 if(isParking()){
  const zone=String(t.zone??'').trim();
  return [t.section,/^\d+(?:[.,-]\d+)*$/.test(zone)?'Захватка '+zone:zone,t.floor?'Этаж / № '+t.floor:''].filter(Boolean).join(' · ');
 }
 if(isFinishing())return printZone(t);
 if(isCombined())return window.GPR_COMBINED.metadata(t);
 if(isLifts())return [t.building,t.zone].filter(Boolean).join(' · ');
 return '';
}
function printRows(){const rows=treeRows($('printScope').value==='all',true),bb=baseBy(),by=new Map(shown.tasks.map(t=>[t.id,t]));const options=printOptions(),mapped=rows.map(({t,depth})=>({id:t.id,num:t.num,contractor:t.contractor,comment:t.note??t.comment,resourceName:t.resourceName,people:t.people,direction:t.direction,building:t.building,block:t.block,floor:t.floor,reservoir:t.reservoir,part:t.part,parent:t.parent,sectionKey:printSection(t),sectionTitle:printSection(t),blockTitle:options.finishingGantt?printSection(t,false):undefined,floorTitle:options.finishingGantt?printFloor(t):undefined,facts:t.facts,unit:t.unit,quantity:nf(W.done(t))+' / '+(t.vol??'—'),preds:(t.preds||[]).map(p=>({...p,label:by.get(p.id)?.name||p.id})),name:liftPrintName(t),zone:printZone(t),context:t.summary?'':isFinishing()?[t.room,t.roomName,t.category,options.showContractor?null:t.contractor].filter(Boolean).join(' · '):locationLabel(t,false),summary:t.summary,start:t.start,finish:t.finish,baseStart:bb[t.id]?.start,baseFinish:bb[t.id]?.finish,duration:durationValue(t)==null?'—':nf(durationValue(t)),progress:progressLabel(t),progressQuantity:W.quantity()&&!t.summary,milestone:t.ms&&!t.summary,category:isLifts()&&t.summary?(t.parent==='lifts-root'?'lift-building':'lift-group'):window.GPR_FINISHING.rowClass(t)}));const selected=window.GPR_REPORT.filterRows(mapped,options),fullSections=isFinishing()&&(!options.finishingGantt||options.finishingView!=='blocks')?shown.tasks.filter(t=>!t.hidden).map(t=>({id:t.id,summary:t.summary,sectionKey:printSection(t),start:t.start,finish:t.finish,baseStart:bb[t.id]?.start,baseFinish:bb[t.id]?.finish,progress:C.progress(t),milestone:t.ms})):[];const result=options.finishingGantt?window.GPR_REPORT.finishingRows(selected,options,fullSections):isFinishing()?window.GPR_REPORT.sectionRows(selected,fullSections):selected;result.metricRows=selectionMetricRows();result.dependencyRows=shown.tasks;result.criticalSource=shown.tasks.map(t=>({...t,criticalContext:criticalPrintContext(t)}));return result;}
function printOptions(){const from=$('printStart').value||$('rangeStart').value,to=$('printEnd').value||$('rangeEnd').value,a=C.time(from),b=C.time(to);return {span:$('printScale').value==='fit'?Math.round((b-a)/C.DAY)+1:+$('printScale').value,mode:W.facts()?'facts':view==='compare'?'cut':'gantt',engineeringLegend:isFinishing(),finishingGantt:isFinishing()&&!W.facts()&&view!=='compare',showLinks:$('printLinks').checked,showCriticalPath:$('printCriticalPath').checked,criticalTarget:criticalToolbar.target(),criticalFinish:Number.isFinite(mockCritical?.forecast)?new Date(mockCritical.forecast*C.DAY).toISOString().slice(0,10):null,criticalIds:mockCritical?.critical||new Set(),criticalLinks:mockCritical?.links||new Set(),...W.printOptions(shown.settings.title),date:fmt($('reportDate').value),baseline:$('baselineSelect').selectedOptions[0]?.textContent,today:$('reportDate').value,paper:$('paper').value,start:from,end:to};}
function estimatePrint(){try{const rows=printRows(),o=printOptions(),pages=window.GPR_REPORT.plan(rows,o.start,o.end,o.paper,o.span,o.mode,o.targetPages,o);$('printEstimate').textContent=W.pageEstimate(rows,o,pages);return true;}catch(e){$('printEstimate').textContent=e.message;return false;}}
function printTable(){return window.GPR_REPORT.prepare(document,printRows(),printOptions());}
W.mount(document.querySelector('.mock-top'),render);W.printControls();
const holidays=window.GPR_HOLIDAYS.mount($('rangeEnd').closest('label'),()=>[$('rangeStart').value,$('rangeEnd').value]);
function mockCutRows(data,visible=false,complete=false){const saved=shown,savedCollapsed=collapsed;try{shown=data;if(visible)collapsed=new Set;C.rollup(shown,today);const parkingCut=visible&&!complete&&isParking();const ordered=visible?treeRows(false,parkingCut,complete,parkingCut):data.tasks.map(t=>({t,depth:0}));return ordered.map(({t,depth},i)=>({...t,start:t.start?C.date(t.start):null,finish:t.finish?C.date(t.finish):null,depth,order:i,context:locationLabel(t)}));}finally{shown=saved;collapsed=savedCollapsed;}}
async function saveCutComment(id,value){
 await inlineEdits.flush();
 if(!owner||busy||dirty)throw Error('Закройте карточку и дождитесь завершения сохранения.');
 const next=C.copy(live),task=next.tasks.find(t=>t.id===id&&!t.summary);
 if(!task)throw Error('Работа не найдена в текущем графике.');
 window.GPR_CUTS.setTaskComment(task,value);
 await commit(next,'Комментарий сохранён',{inline:true});
}
const cuts=new window.GPR_CUTS.Controller({client,id:()=>sid,normalize:d=>mockCutRows(d),isParking,updateFilters:rows=>refreshWorkOptions(rows.length?rows:undefined),visible:d=>mockCutRows(d,true),printPeriod:()=>{const p=$('periodOnly').checked&&calendarPeriod();return p&&p.a+'/'+p.b;},metricRows:d=>mockCutRows(d,true,true),canEdit:()=>owner&&!busy,canSeeAdjustments:()=>owner,saveComment:saveCutComment,archiveTasks:id=>taskBatch.archive(id),onBaselineChanged:record=>record.id===$('baselineSelect').value?selectBase():undefined,openTask:id=>openEditor(id),host:$('workspace'),mount:$('views').parentElement,title:()=>W.title(live?.settings.title||'График работ'),baseId:async()=>{await loadBaselines();return $('baselineSelect').value;},blocked:()=>{if(dirty){error(Error('Сначала сохраните или закройте карточку.'));return true;}return false;}});
const taskBatch=window.GPR_TASK_BATCH.mount({
 client,id:()=>sid,host:$('workspace'),mount:$('calendarControlRow'),
 search:()=>$('search').value,
 notice:message=>{$('saveStatus').textContent=message;},
 canEdit:()=>owner&&!busy&&!historical,
 canSelect:()=>owner&&!historical&&view==='gantt'&&!W.facts(),
 version:id=>versions.get('task/'+id),blocked:()=>{if(!dirty)return false;error(Error('Сначала сохраните или закройте карточку.'));return true;},
 flush:()=>inlineEdits.flush(),refresh:()=>load()
});
for(const id of ['reportDate','compareDate','compare','baselineSelect']){const el=$(id);(el.closest('label')||el).hidden=true;}

$('print').onclick=async()=>{await inlineEdits.flush();if(isParking()&&view==='parkingVolumes'){window.GPR_PARKING_VOLUMES.openPrint({tasks:treeRows(true,false,true).map(r=>r.t),asOf:W.asOf(),progress:t=>C.progress(t)});return;}if(cuts.active){cuts.print();return;}if(!shown)return;W.configurePrint({mode:W.facts()?'facts':view==='compare'?'cut':'gantt',context:isFinishing()||isParking()||isCombined(),quantityAvailable:shown.tasks.some(t=>t.vol>0),sectionBreaks:!isFinishing()&&!isCombined(),finishing:isFinishing(),profile:sid});$('printStart').value=$('rangeStart').value;$('printEnd').value=$('rangeEnd').value;$('printRangeControls').hidden=view==='compare';$('printScaleLabel').hidden=view==='compare';$('printCriticalPath').disabled=view!=='gantt'||W.facts();$('printCriticalPath').checked=!$('printCriticalPath').disabled&&criticalToolbar.active();estimatePrint();$('printDialog').showModal();};$('printDialog').addEventListener('change',estimatePrint);
$('doPrint').onclick=async()=>{const button=$('doPrint');button.disabled=true;button.textContent='Подготовка…';try{await new Promise(resolve=>setTimeout(resolve,0));window.GPR_REPORT.preview(document,printRows(),printOptions());$('printDialog').close();}catch(e){error(e);}finally{button.disabled=false;button.textContent='Открыть печать';}};
function syncScheduleSelect(){
 const select=$('scheduleSelect');
 if(select.value!==sid&&Array.from(select.options).some(option=>option.value===sid))select.value=sid;
}
$('printDialog').addEventListener('close',syncScheduleSelect);
window.addEventListener('afterprint',()=>{
 window.GPR_REPORT.close(document);
 syncScheduleSelect();
});
window.addEventListener('pageshow',()=>requestAnimationFrame(syncScheduleSelect));
function downloadDetailedSchedule(){if(!shown)return;const b=baseBy(),rows=[['ID','Работа','Группа','Готовность, %','Начало','Окончание','Базовое начало','Базовое окончание','Предшественники','Комментарий'],...treeRows().map(({t})=>[t.num,t.name,shown.tasks.find(x=>x.id===t.parent)?.name,C.progress(t),C.date(t.start),C.date(t.finish),b[t.id]?C.date(b[t.id].start):'',b[t.id]?C.date(b[t.id].finish):'',(t.preds||[]).map(p=>p.id+' '+p.type+' '+p.lag).join('; '),t.note])];const quote=v=>{let s=String(v??'');if(/^[=+@-]/.test(s)&&typeof v!=='number')s="'"+s;return'"'+s.replace(/"/g,'""')+'"';};const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=(isLifts()?'Лифты_':isFinishing()?'Отделка_инженерка_':isCombined()?'Кровля_Кладка_Инжздания_':'Мокап_')+$('reportDate').value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('export').onclick=()=>{
 if(!shown)return;
 const data=shown,bb=baseBy(),asOf=W.asOf(),critical=mockCritical?.critical;
 const numbers=window.GPR_TASK_PICKER.catalog(data.tasks).numbers;
 const map=t=>{
  const start=C.date(t.start),finish=C.date(t.finish),b=bb[t.id];
  const baseStart=C.date(b?.start),baseFinish=C.date(b?.finish),status=window.GPR_CUTS.taskStatus(t,asOf);
  return {num:t.summary?'':t.num??numbers.get(t.id),name:t.name,note:t.note,percent:C.progress(t,asOf),
   start,finish,baseStart,baseFinish,actualStart:C.date(t.actualStart),actualFinish:C.date(t.actualFinish),
   finishRule:window.GPR_SCHEDULE_XLSX.dayRule(t,data.settings,keepPlanDates()),shift:finish&&baseFinish?(C.time(finish)-C.time(baseFinish))/C.DAY:null,
   status:status.label,statusKind:status.kind,days:durationValue(t),contractor:t.contractor,resource:t.resourceName,
   milestone:t.ms,critical:criticalToolbar.active()&&critical?.has(t.id),
   category:isFinishing()?window.GPR_FINISHING.rowClass(t):null};
 };
 const all=ScheduleTools.treeExport(data.tasks,map);
 const selection=treeRows(true,true,false,true).map(({t,depth})=>({...map(t),depth,group:!!t.summary}));
 const range=calendarPeriod(),canExport=()=>shown===data&&(!isPrivate()||owner);
 ScheduleTools.openExport({title:data.settings.title,selection,all,period:range?{start:range.a,finish:range.b}:null,
  detailed:downloadDetailedSchedule,canExport});
};
$('scheduleSelect').onchange=async e=>{
 const select=e.currentTarget,requested=select.value;
 syncScheduleSelect();
 if(!requested||requested===sid)return;
 select.disabled=true;
 try{
  await inlineEdits.flush();
  if(busy||dirty&&!confirm('Переключить график без сохранения карточки?'))return;
  if(requested===ScheduleTools.ADD){ScheduleTools.openCreate(client);return;}
  location.href=await window.GPR_CUTS.scheduleUrl(client,requested);
 }catch(e){error(e);}
 finally{select.disabled=false;}
};
$('refresh').onclick=()=>inlineEdits.flush().then(()=>load()).catch(error);$('compare').onclick=()=>selectStates().catch(error);for(const id of ['reportDate','compareDate'])$(id).onchange=()=>{if(dirty&&!confirm('Закрыть несохранённые изменения?'))return;closeEditor(true);selectStates().catch(error);};
let calendarPeriodTimer;
function applyCalendarPeriod(){
 if(!calendarPeriod()){$('periodNotice').textContent='Введите обе даты полностью (год из четырёх цифр), начало не позже окончания; период до 730 дней.';return;}
 $('periodNotice').textContent='';$('lookAhead').value='';$('rowMode').disabled=false;collapsed.clear();render();
}
for(const id of ['rangeStart','rangeEnd'])$(id).onchange=()=>{clearTimeout(calendarPeriodTimer);calendarPeriodTimer=setTimeout(applyCalendarPeriod,450);};
$('periodOnly').onchange=applyCalendarPeriod;
const rowModeKey='gpr-row-mode:'+sid;
const savedRowMode=localStorage.getItem(rowModeKey);
const rememberedRowMode=savedRowMode==='tree'||savedRowMode==='flat';
if(rememberedRowMode)$('rowMode').value=savedRowMode;
$('rowMode').onchange=()=>{localStorage.setItem(rowModeKey,$('rowMode').value);render();};
for(const id of ['includeOverdue','hideDone','showLinks'])$(id).onchange=render;$('search').oninput=render;
$('groupFilter').onchange=()=>{W.filterChanged('groupFilter');render();};
$('views').querySelector('[data-view="history"]').hidden=true;
$('views').querySelectorAll('button').forEach(b=>b.onclick=async()=>{await inlineEdits.flush();if(dirty){error(Error('Сначала сохраните или закройте карточку.'));return;}view=b.dataset.view;for(const x of $('views').querySelectorAll('button'))x.classList.toggle('on',x===b);if(view==='compare'||view==='history'){$('criticalToolbar').hidden=true;historical=false;shown=C.copy(live);refreshWorkOptions();await cuts.activate();}else{cuts.deactivate();await selectStates().catch(error);}});$('zooms').querySelectorAll('button').forEach(b=>b.onclick=()=>{zoom=b.dataset.zoom;$('zooms').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));render();});$('collapse').onclick=()=>{if(cuts.active){cuts.toggleGroups();return;}if(collapsed.size)collapsed.clear();else shown?.tasks.filter(t=>t.summary&&t.parent).forEach(t=>collapsed.add(t.id));$('collapse').textContent=collapsed.size?'Развернуть группы':'Свернуть группы';render();};
$('login').onclick=()=>{$('authError').textContent='';$('authDialog').showModal();};$('authCancel').onclick=()=>{$('authDialog').close();$('password').value='';};$('authForm').onsubmit=async e=>{e.preventDefault();$('authSubmit').disabled=true;try{await response(client.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value}));$('password').value='';$('authDialog').close();await load();}catch(e){$('authError').textContent=e.message;}finally{$('authSubmit').disabled=false;}};
$('logout').onclick=async()=>{if(busy)return;if(dirty&&!confirm('Выйти без сохранения?'))return;await response(client.auth.signOut({scope:'local'}));session=null;if(isPrivate())lockPrivate();closeEditor(true);await load().catch(error);};
client.auth.onAuthStateChange?.(event=>{
 if(event!=='SIGNED_OUT')return;
 session=null;owner=false;taskBatch.clearHistory();cuts.clearPrivateAdjustments();
 if(isPrivate())lockPrivate();else setAccess();
});
window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&draft)closeEditor();});
document.body.classList.add('compact-rows');$('compact').onchange=()=>{document.body.classList.toggle('compact-rows',$('compact').checked);scheduleLinks();};$('nameWidth').oninput=()=>{document.documentElement.style.setProperty('--name-width',$('nameWidth').value+'px');render();};$('lookAhead').onchange=()=>{$('rowMode').disabled=false;if($('lookAhead').value){collapsed.clear();$('rangeStart').value=$('reportDate').value;$('rangeEnd').value=C.date(C.time($('reportDate').value)+(+$('lookAhead').value-1)*C.DAY);}render();};
$('reportDate').value=today;$('compareDate').value=C.date(C.time(today)-7*C.DAY);$('rangeStart').value=C.date(C.time(today)-14*C.DAY);$('rangeEnd').value=C.date(Date.UTC(+today.slice(0,4),+today.slice(5,7)+1,0));
StartConfirmation.bind($('workspace'),{
 read:id=>{
  const task=live?.tasks.find(t=>t.id===id);
  if(owner&&!historical&&task&&needsStartConfirmation(task,StartConfirmation.today()))
   return {id,name:task.name,start:C.date(task.start)};
 },
 save:async ({id,start},action,value)=>{
  await inlineEdits.flush();
  if(dirty||busy)throw Error('Закройте карточку и дождитесь завершения сохранения.');
  if(!owner||historical)throw Error('Доступ только на просмотр.');
  const next=C.copy(live),task=next.tasks.find(t=>t.id===id),day=StartConfirmation.today();
  if(!task||C.date(task.start)!==start||!needsStartConfirmation(task,day))throw Error('Работа изменена. Откройте уточнение заново.');
  StartConfirmation.apply(task,action,value,start,day);
  if(action==='actual')task.actualStart=withDate(value,task.start);
  if(action==='plan'){
   task.start=withDate(value,task.start);
   task.finish=C.addWork(task.start,task.workMinutes,next.settings.calendars[task.calendar||next.settings.defaultCalendar]);
   C.cascade(live,next,id);
  }
  await commit(next,'Уточнение старта сохранено',{inline:true});
  render();
 }
});
$('startReminderOnly').onchange=render;
// DOM-backed diagnostic hooks for local integration tests, never used for production data loading.
window.GPR_MOCKUP={load,printTable,getData:()=>C.copy(live),getShown:()=>shown&&C.copy(shown),getPrior:()=>prior&&C.copy(prior),openEditor,render};
const shareView=window.GPR_SHARE_VIEW.mount({
 host:document.querySelector('.mock-top'),tabs:$('views'),cuts,workspace:$('workspace'),
 schedule:()=>sid,title:()=>$('title').textContent,render,
 extra:()=>({zoom,closed:[...collapsed],parking:view==='parkingVolumes'?window.GPR_PARKING_VOLUMES.shareState():undefined}),
 applyExtra(data={}){
  if(['day','week','month'].includes(data?.zoom))zoom=data.zoom;
  $('zooms').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.zoom===zoom));
  if(Array.isArray(data?.closed)){collapsed.clear();for(const id of data.closed)if(typeof id==='string')collapsed.add(id);}
  if(isParking())window.GPR_PARKING_VOLUMES.restoreShareState(data?.parking);
 },
 async activate(tab){
  const button=[...$('views').querySelectorAll('button')].find(b=>!b.hidden&&b.dataset.view===tab);
  if(button&&!button.classList.contains('on'))await button.onclick();
  else render();
 }
});
if(isPrivate()){document.body.classList.add('private-locked');$('authForm').querySelector('p').textContent='График закрыт на время интеграции и тестирования. Вход доступен владельцу.';$('title').textContent=privateTitles[sid];document.title=privateTitles[sid]+' · ГПР';}
try{await load();}catch(e){error(e);$('accessStatus').textContent=isPrivate()||sid.startsWith('gpr-')&&!session?'Закрытый график · требуется вход':'Не удалось подключиться';if(isPrivate())$('workspace').innerHTML='<div class="m-empty">График доступен владельцу после входа. Используйте кнопку «Войти для редактирования».</div>';}
})();














