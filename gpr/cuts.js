'use strict';
(function(root){
const START='2026-11-17',DAY=86400000,copy=x=>JSON.parse(JSON.stringify(x)),date=x=>x?String(x).slice(0,10):null,time=x=>x?Date.parse(date(x)+'T00:00:00Z'):NaN,fmt=x=>x?date(x).split('-').reverse().join('.'):'—',esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const delta=(a,b)=>Number.isFinite(time(a)-time(b))?Math.round((time(a)-time(b))/DAY):null;
const signed=n=>n==null?'—':(n>0?'+':'')+n+' дн.';
function adjusted(rows,edits,day){const result=rows.map(x=>({...x,originalFinish:x.finish,correction:null})),by=new Map(result.map(t=>[t.id,t]));
 const latest=new Map;for(const e of edits.filter(e=>e.day===day&&!Object.hasOwn(e,'deviation')))latest.set(e.taskId,e);
 for(const [id,e] of latest){const t=by.get(id);if(t&&!t.summary&&!e.revoked){t.start=e.start||null;t.finish=e.finish||null;t.correction=e;}}
 // Summary dates follow all descendants after corrections, never just visible leaves.
 const kids=new Map;for(const t of result){if(!kids.has(t.parent))kids.set(t.parent,[]);kids.get(t.parent).push(t);}const active=new Set;
 function visit(t){if(!t.summary||active.has(t.id))return;active.add(t.id);const children=kids.get(t.id)||[];children.forEach(visit);for(const k of ['start','finish']){const ds=children.map(c=>c[k]).filter(Boolean).sort();if(ds.length)t[k]=k==='start'?ds[0]:ds.at(-1);}t.correctedGroup=children.some(c=>c.correction||c.correctedGroup);active.delete(t.id);}
 result.forEach(visit);return result;}
function comparison(before,after,base,edits,a,b,apply=true){const one=apply?adjusted(before,edits,a):adjusted(before,[],a),two=apply?adjusted(after,edits,b):adjusted(after,[],b),old=new Map(one.map(t=>[t.id,t])),newer=new Map(two.map(t=>[t.id,t])),baseMap=new Map(base.map(t=>[t.id,t])),structure=[...two,...one.filter(t=>!newer.has(t.id))],baseline=new Map(adjusted(structure.map(t=>({...t,start:baseMap.get(t.id)?.start||null,finish:baseMap.get(t.id)?.finish||null})),[],a).map(t=>[t.id,t]));
 return [...two,...one.filter(t=>!newer.has(t.id))].map(t=>{const x=old.get(t.id),y=newer.get(t.id),z=baseline.get(t.id),was=delta(x?.finish,z?.finish),now=delta(y?.finish,z?.finish),change=was==null||now==null?null:now-was;
 return {...t,before:x,after:y,base:z,was,now,change,added:!x,removed:!y,correctionDelta:x?.correction?delta(x.finish,x.originalFinish):null,correctionDeltaAfter:y?.correction?delta(y.finish,y.originalFinish):null};});}
function applyFinishObservation(rows,observation,convention='finish-minus-plan',edits=[],baseId,firstDay=observation?.day){
 const corrections=new Map;
 for(const e of edits){
  if(e.day===firstDay&&e.baselineId===baseId&&Object.hasOwn(e,'deviation'))corrections.set(e.taskId+'|'+e.baselineFinish,e);
 }
 const sourceSign=convention==='plan-minus-finish';
 return rows.map(t=>{
  const now=sourceSign&&t.now!=null?-t.now:t.now;
  let was=observation?null:sourceSign&&t.was!=null?-t.was:t.was,finishObservation=null;
  if(!t.summary){
   const original=observation?.values?.[t.id],baselineFinish=date(t.base?.finish);
   const edit=baselineFinish?corrections.get(t.id+'|'+baselineFinish):null;
   const correction=edit&&!edit.revoked&&Number.isInteger(edit.deviation)?edit:null;
   if(Number.isFinite(original?.value)&&(original.baselineFinish||null)===baselineFinish)was=original.value;
   if(correction||observation&&was!=null)finishObservation={day:firstDay,column:observation?(observation.column||'AI'):null,value:correction?.deviation??was,original:was,correction};
   was=correction?.deviation??was;
  }
  const change=was==null||now==null?null:sourceSign?was-now:now-was;
  return {...t,was,now,change,deviationConvention:convention,finishObservation,added:observation?false:t.added,removed:observation?false:t.removed};
 });
}
function deviationClass(t,key){const n=t[key];if(n==null||n===0)return '';const late=['now','was'].includes(key)&&t.deviationConvention==='plan-minus-finish'?n<0:n>0;return late?'bad':'good';}
function historyFloor(base){const d=base?.historyStart;return /^\d{4}-\d{2}-\d{2}$/.test(d||'')&&d>START?d:START;}
function validateDates(a,b){if(!/^\d{4}-\d{2}-\d{2}$/.test(a)||!/^\d{4}-\d{2}-\d{2}$/.test(b)||!Number.isFinite(time(a)+time(b))||a<START||b>today()||a>b)throw Error('Выберите две даты с 17.11.2026 по сегодняшний день; первая не позже второй.');}
const shortFmt=x=>x?date(x).slice(8,10)+'.'+date(x).slice(5,7)+'.'+date(x).slice(2,4):'—';
const DEFAULT_COLUMNS={section:true,name:true,contractor:false,progress:false,status:true,comment:true,start:true,finish:true,baseStart:true,baseFinish:true,now:true,was:true,finishA:false,finishB:false,change:false,correction:false};
const SCREEN_COLUMNS={...DEFAULT_COLUMNS,section:false,comment:false,change:true};
function compactStructure(rows){
 const by=new Map(rows.map(t=>[t.id,t])),out=[],added=new Set;
 for(const t of rows){if(t.summary)continue;const path=[],seen=new Set;for(let v=by.get(t.parent);v&&!seen.has(v.id);v=by.get(v.parent)){seen.add(v.id);path.unshift(v);}let parent=null;
  if(path.length){const top={...path[0],parent:null,reportLevel:0};if(!added.has(top.id)){out.push(top);added.add(top.id);}parent=top.id;if(path.length>1){const last=path.at(-1),id='cut-group-'+last.id;if(!added.has(id)){out.push({...last,id,parent:top.id,reportLevel:1,name:path.slice(1).map(t=>t.name).join(' · ')});added.add(id);}parent=id;}}
  out.push({...t,parent});
 }return out;
}
function parkingStructure(rows){
 const compact=compactStructure(rows),by=new Map(compact.map(t=>[t.id,t])),groups=new Map;
 for(const task of compact){
  if(task.summary)continue;
  const parent=by.get(task.parent),top=by.get(parent?.parent)||parent;
  const sectionName=top?.name||rowSource(task).section||'',sectionId=top?.id||'parking-cut-section:'+sectionName;
  if(!groups.has(sectionId))groups.set(sectionId,{header:sectionName?{id:sectionId,name:sectionName,summary:true,reportLevel:0,parent:null}:null,children:new Map});
  const section=groups.get(sectionId),zone=top!==parent?parent?.name:'';
  const storedZone=/^parking-section-[12]$/.test(sectionId)?String(rowSource(task).zone||'').trim():'';
  const name=(storedZone||zone||'').replace(/^Захв\.\s*/i,'Захватка ').replace(/^(\d+(?:\.\d+)?)$/,'Захватка $1');
  const id=name?'parking-cut-zone:'+JSON.stringify([sectionId,name]):null;
  if(!section.children.has(id))section.children.set(id,{header:id?{id,name,summary:true,reportLevel:1,parent:sectionId}:null,tasks:[]});
  section.children.get(id).tasks.push({...task,parent:id||section.header?.id||null});
 }
 const result=[];
 for(const {header,children} of groups.values()){
  if(header)result.push(header);
  for(const zone of children.values()){
   if(zone.header)result.push(zone.header);
   result.push(...zone.tasks);
  }
 }
 return result;
}
function printableRows(rows,excluded=new Set){const by=new Map(rows.map(t=>[t.id,t])),keep=new Set;for(const t of rows)if(!t.summary&&!excluded.has(t.id)){keep.add(t.id);const seen=new Set;for(let v=by.get(t.parent);v&&!seen.has(v.id);v=by.get(v.parent)){seen.add(v.id);keep.add(v.id);}}return rows.filter(t=>keep.has(t.id));}
function cutColumns(o={}){if((o.compactDates??o.combinedPrint)&&!o._combinedColumns){const cols=cutColumns({...o,_combinedColumns:true}),out=[];for(const c of cols){if(c.key==='start'&&cols.some(x=>x.key==='finish'))out.push({key:'currentDates',label:'Текущие сроки',width:13});else if(c.key==='baseStart'&&cols.some(x=>x.key==='baseFinish'))out.push({key:'baseDates',label:'Базовые сроки',width:13});else if(c.key==='finish'&&cols.some(x=>x.key==='start')||c.key==='baseFinish'&&cols.some(x=>x.key==='baseStart'))continue;else out.push({...c,width:c.key==='name'?32:c.width});}return out;}const selected={...DEFAULT_COLUMNS,...o.cutColumns};if(o.showCutDates!==undefined)selected.finishA=selected.finishB=o.showCutDates;return [['section','Раздел / захватка',12],['name','Работа',21],['contractor','Подрядчик',12],['progress','Готовность, %',6],['status','Статус',9],['comment','Комментарий',17],['start','Текущее начало',6],['finish','Текущее окончание',6],['baseStart','Базовое начало',6],['baseFinish','Базовое окончание',6],['now',o.deviationConvention==='plan-minus-finish'?'Отклонение окончания':'Отклонение на '+shortFmt(o.secondDate),7],['was','Отклонение на '+shortFmt(o.firstDate),7],['finishA','Окончание на '+shortFmt(o.firstDate),7],['finishB','Окончание на '+shortFmt(o.secondDate),7],['change','Изменение прогноза окончания',9],['correction','Уточнение оценки',10]].filter(([key])=>key==='name'||selected[key]).map(([key,label,width])=>({key,label,width}));}
function printCutColumns(o){
 const cols=cutColumns(o).filter(c=>c.key!=='correction'),comment=cols.find(c=>c.key==='comment');
 if(!comment||!root.GPR_REPORT.isCombinedPrint(o))return cols;
 return cols.filter(c=>c.key!=='comment').flatMap(c=>c.key==='name'?[c,{...comment,width:12}]:[c]);
}
function updateBaselineDates(data,task,start,finish){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(finish||'')||!Number.isFinite(time(finish))||start&&(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(time(start))||start>finish)){
  throw Error('Укажите корректные базовые даты.');
 }
 const tasks=data.state?.tasks,previous=data.items?data.items[task.id]:tasks?.find(t=>t.id===task.id);
 if(!data.items&&!Array.isArray(tasks))throw Error('Неизвестный формат базового плана.');
 const [oldStart,oldFinish]=Array.isArray(previous)?previous:[previous?.start,previous?.finish];
 if(date(oldStart)===start&&date(oldFinish)===finish)return null;
 const next={...data,taskBaselineUpdates:[...(data.taskBaselineUpdates||[]),{
  taskId:task.id,at:new Date().toISOString(),before:previous||null,start,finish
 }]};
 if(data.items)return {...next,items:{...data.items,[task.id]:[start,finish]}};
 const updated={...(previous||task),start,finish,baselineStart:start,baselineFinish:finish};
 return {...next,state:{...data.state,tasks:previous?tasks.map(t=>t.id===task.id?updated:t):[...tasks,updated]}};
}
function correctionNotes(t){return [...new Set([t.before?.correction,t.after?.correction].filter(Boolean).map(e=>shortFmt(e.day)+': '+e.reason))];}
function rowSource(t){return t.after||t.before||t;}
const STATUSES={not_started:['Не начато','pending'],in_progress:['В работе','running'],paused:['Приостановлено','paused'],completed:['Завершено','done']};
function statusOptions(t,asOf){
 const auto=taskStatus({...t,status:''},asOf).label;
 const selected=t.status&&root.GPR_REPORT.progressValue(t,asOf)>=100?'completed':t.status||'';
 const choices=[['','Авто · '+auto],...Object.entries(STATUSES).map(([v,[label]])=>[v,label])];
 if(selected&&!validStatus(selected))choices.push([selected,selected]);
 return choices.map(([value,label])=>`<option value="${esc(value)}" ${selected===value?'selected':''}>${esc(label)}</option>`).join('');
}
function validStatus(value){return value===''||Object.hasOwn(STATUSES,value);}
function displayProgress(progress){return progress>=100?100:Math.min(99.9,Number(progress.toFixed(1)));}
function syncTaskCompletion(task,progress){
 task.closed=progress>=100;
 if(progress>=100)task.status='completed';
 else if(task.status==='completed')task.status='';
}
function setManualProgress(task,progress){
 task.progressMode='percent';
 task.manualPercent=task.percent=progress;
 task.progressKnown=true;
 delete task.factProgressOpening;
 syncTaskCompletion(task,progress);
}
function setTaskStatus(task,value,progress){
 if(!validStatus(value))throw Error('Выберите статус из списка.');
 if(value==='completed'){setManualProgress(task,100);return;}
 if(value&&progress>=100)throw Error('Сначала укажите готовность ниже 100%.');
 task.status=value;
}
function taskStatus(t,asOf){
 if(t.summary)return {label:'',kind:''};
 if(t.removed)return {label:'Удалена',kind:'removed'};
 const s=rowSource(t),p=root.GPR_REPORT.progressValue(s,asOf);
 if(p>=100)return {label:'Завершено',kind:'done'};
 const raw=typeof s.status==='string'?s.status.trim():'';
 if(raw){
  if(Object.hasOwn(STATUSES,raw))return {label:STATUSES[raw][0],kind:STATUSES[raw][1]};
  return {label:raw,kind:/приост|paused/i.test(raw)?'paused':/не нач|not_started/i.test(raw)?'pending':/заверш|оконч|completed/i.test(raw)?'done':/работе|начаты|in_progress/i.test(raw)?'running':'pending'};
 }
 return s.actualFinish||s.closed?{label:'Завершено',kind:'done'}:s.actualStart||p>0?{label:'В работе',kind:'running'}:{label:'Не начато',kind:'pending'};
}

function sectionLabel(t,by=new Map){const s=rowSource(t);if(s.zone)return s.zone;const loc=[s.building,s.block&&(String(s.block).startsWith('Блок')?s.block:'Блок '+s.block),s.floor&&(String(s.floor).startsWith('Этаж')?s.floor:'Этаж '+s.floor)].filter(Boolean).join(' · ');if(loc)return loc;const path=[],seen=new Set;for(let p=by.get(t.parent);p&&!seen.has(p.id);p=by.get(p.parent)){seen.add(p.id);if(p.parent||path.length===0)path.unshift(p.name);}return path.join(' · ')||s.section||s.context||'—';}
function changeText(t){return t.added?'Новая позиция':t.removed?'Удалена':t.change==null?'Нет данных':t.change===0?'Без изменений':(t.change>0?'Ухудшение ':'Улучшение ')+Math.abs(t.change)+' дн.';}
function commentText(t){const s=rowSource(t);return t.cutComment??s.comment??s.note??'';}
function setTaskComment(task,value){
 task.note=value;
 if(Object.hasOwn(task,'comment'))task.comment=value;
}
function isReservoirCutRow(t){return rowSource(t).building==='РЧВ';}
function hasReservoirPartColumn(t,o){
 return o.printCut&&root.GPR_REPORT.isCombinedPrint(o)&&(o.cutColumns?.section??DEFAULT_COLUMNS.section)&&isReservoirCutRow(t);
}
function reservoirPartLabel(t){
 const part=String(rowSource(t).part||'').trim();
 return part?part.charAt(0).toLocaleUpperCase('ru-RU')+part.slice(1):'—';
}
function printedPart(t,o){
 return o.printCut&&root.GPR_REPORT.isCombinedPrint(o)&&!hasReservoirPartColumn(t,o)&&o.cutColumns?.comment!==false&&isReservoirCutRow(t)?rowSource(t).part||'':'';
}
function correctionText(t,o){return t.correctionDelta==null&&t.correctionDeltaAfter==null?(t.correctedGroup?'Уточнены вложенные работы':'—'):[t.correctionDelta!=null?shortFmt(o.firstDate)+': '+signed(t.correctionDelta):'',t.correctionDeltaAfter!=null?shortFmt(o.secondDate)+': '+signed(t.correctionDeltaAfter):''].filter(Boolean).join('; ');}
function cutCell(t,key,o={}){const s=t.after,st=taskStatus(t,o.secondDate),notes=o.printCut?[]:correctionNotes(t);let text='',cls='';if(key==='currentDates'||key==='baseDates'){const row=key==='baseDates'?t.base:t.after;return `<td data-cut-column="${key}" class="cut-date-range">${row?.start||row?.finish?shortFmt(row?.start)+' — '+shortFmt(row?.finish):'—'}</td>`;}if(key==='section')text=hasReservoirPartColumn(t,o)?reservoirPartLabel(t):sectionLabel(t,o.by);else if(key==='name')return `<td class="cut-work" data-cut-column="name"><b>${esc(t.name)}</b>${o.combinedPrint&&t.context&&!hasReservoirPartColumn(t,o)&&t.context!==printedPart(t,o)?`<small>${esc(t.context)}</small>`:''}${t.added||t.removed?`<small>${esc(changeText(t))}</small>`:''}</td>`;else if(key==='contractor')text=rowSource(t).contractor||'';else if(key==='status')return `<td data-cut-column="status"><span class="cut-status cut-status-${st.kind}"><i></i>${esc(st.label)}</span></td>`;else if(key==='comment')return `<td class="cut-comment" data-cut-column="comment">${o.editComment&&t.after&&!t.removed?`<button type="button" class="cut-comment-button" data-comment-cut="${esc(t.id)}" aria-label="Изменить комментарий: ${esc(t.name)}">${esc(commentText(t)||'Добавить комментарий')} <span aria-hidden="true">✎</span></button>`:esc([...new Set([printedPart(t,o),commentText(t)].filter(Boolean))].join(' · '))}${notes.length?`<small class="cut-adjusted-mark" title="${esc(notes.join('; '))}">✎ Оценка уточнена${o.showCorrectionNotes?' · '+esc(notes.join('; ')):''}</small>`:''}</td>`;else if(key==='progress'){const n=s?root.GPR_REPORT.progressValue(s,o.secondDate):null;text=n==null?'—':n.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%';}else if(key==='start')text=shortFmt(s?.start);else if(key==='finish')text=shortFmt(s?.finish);else if(key==='baseStart')text=shortFmt(t.base?.start);else if(key==='baseFinish')text=shortFmt(t.base?.finish);else if(key==='finishA')text=shortFmt(t.before?.finish);else if(key==='finishB')text=shortFmt(t.after?.finish);else if(key==='correction')text=correctionText(t,o);else if(key==='change'){text=changeText(t);cls=t.change>0?'bad':t.change<0?'good':'';}else{text=signed(t[key]);cls=deviationClass(t,key);}const observationCorrection=!o.printCut&&key==='was'?t.finishObservation?.correction:null;
 return `<td data-cut-column="${key}" class="${['now','was','change'].includes(key)?'cut-number ':''}${cls}"${key==='now'?` title="${esc(changeText(t))}"`:''}>${key==='was'&&o.editDeviation&&!t.removed&&t.base?.finish?`<button type="button" class="cut-deviation-button" data-deviation-cut="${esc(t.id)}" title="Уточнить прошлое отклонение" aria-label="Уточнить прошлое отклонение: ${esc(t.name)}">${esc(text)} ✎</button>`:esc(text)}${observationCorrection?`<small class="cut-adjusted-mark" title="${esc(observationCorrection.reason)}">Уточнено · исходно ${esc(signed(t.finishObservation.original))}${o.showCorrectionNotes?' · '+esc(observationCorrection.reason):''}</small>`:''}</td>`;}

class Controller{
 constructor(o){this.o=o;this.active=false;this.cache=new Map;this.states=null;this.edits=[];this.base=[];this.pending=false;this.sequence=0;this.sid='';this.closed=new Set;this.columns={...DEFAULT_COLUMNS};this.panel=document.createElement('div');this.panel.className='cut-controls';this.panel.hidden=true;
 this.panel.innerHTML=`<label>Было на <input type="date" data-cut="a" min="${START}" max="${today()}" value="${new Date(Math.max(time(START),time(today())-7*DAY)).toISOString().slice(0,10)}"></label><label>Стало на <input type="date" data-cut="b" min="${START}" max="${today()}" value="${today()}"></label><label>Базовый план <select data-cut="base" aria-label="Базовый план среза"></select></label><button class="btn" data-cut="archive" type="button" hidden>Удалённые работы</button><button class="btn" data-cut="refresh">Сравнить</button><label><input type="checkbox" data-cut="changes"> Только изменения</label><label data-cut="private-tools" hidden><input type="checkbox" data-cut="adjusted" checked> Учитывать уточнения</label><label><input type="checkbox" data-cut="comment"> Комментарий</label><button class="btn" data-cut="columns" type="button">Столбцы экрана</button><span class="cut-print-hint" data-cut-print-count></span><span data-cut-history>История с ${fmt(o.historyStart||START)}${esc(root.GPR_REPORT.dependencyLegend(o))}</span><p data-cut="notice" role="status"></p><section class="cut-volume-panel" data-cut="volumes" hidden></section>`;
 o.mount.after(this.panel);this.el=k=>this.panel.querySelector('[data-cut="'+k+'"]');
 this.volumes=new root.GPR_CUT_VOLUMES.Panel(this,this.el('volumes'));
 this.el('archive').onclick=()=>this.o.archiveTasks?.();this.el('refresh').onclick=()=>this.load(true);this.el('columns').onclick=()=>this.customizeColumns();this.el('comment').onchange=()=>{this.columns.comment=this.el('comment').checked;this.saveColumns();this.render();};for(const k of ['a','b'])this.el(k).onchange=()=>this.load();for(const k of ['changes','adjusted'])this.el(k).onchange=()=>this.render();
 }
 error(e){this.volumes?.clear();this.el('notice').textContent=e.message||String(e);this.o.host.innerHTML='<p class="m-empty">'+esc(e.message||e)+'</p>';}
 async activate(){if(this.o.blocked?.())return;this.restoreColumns();this.active=true;document.body.classList.add('cut-view-active');this.panel.hidden=false;await this.load(true);}
 restoreColumns(){const id=this.o.id();if(this.columnSchedule===id)return;this.columnSchedule=id;this.columns={...SCREEN_COLUMNS};this.printColumns=null;this.printFontSize=9;this.printSettings={numbers:true,paper:'A3',layout:'readable',overall:true,metrics:false,predecessors:false,successors:false,header:'yes',pages:0,fill:false};this.excludedPrint=new Set;this.combinedSplit=true;try{const p=JSON.parse(root.localStorage?.getItem('gpr-cut-view-v4:'+id)||'null');if(p){this.columns={...SCREEN_COLUMNS,...p.screen};this.printColumns=p.print||null;this.printFontSize=[9,10,11,12].includes(p.font)?p.font:9;this.excludedPrint=new Set((p.excluded||[]).filter(x=>typeof x==='string'));this.printSettings={...this.printSettings,...p.settings};this.combinedSplit=p.split!==false;}}catch{}}
 printExclusions(){
  const period=this.o.printPeriod?.();
  if(!period){this.periodPrintSelection=null;return this.excludedPrint;}
  const key=this.o.id()+'/'+period;
  if(this.periodPrintSelection?.key!==key)this.periodPrintSelection={key,excluded:new Set()};
  return this.periodPrintSelection.excluded;
 }
 saveColumns(){try{root.localStorage?.setItem('gpr-cut-view-v4:'+this.o.id(),JSON.stringify({screen:this.columns,print:this.printColumns,font:this.printFontSize,excluded:[...(this.excludedPrint||[])],settings:this.printSettings,split:this.combinedSplit}));}catch{}}
 deactivate(){this.active=false;this.panel.hidden=true;document.body.classList.remove('cut-view-active');}
 toggleGroups(){if(this.closed.size)this.closed.clear();else for(const t of this.displayRows())if(t.summary)this.closed.add(t.id);this.render();}
 invalidate(){this.cache.clear();this.states=null;if(this.active)this.load(true);}
 async query(q){const r=await q;if(r.error)throw r.error;return r.data;}
 async loadBase(){const id=this.el('base').value;if(!id){this.base=[];this.baseRecord=null;return;}const r=await this.query(this.o.client.from('gpr_items').select('data,version').eq('schedule_id',this.o.id()).eq('kind','meta').eq('id',id).single());this.baseRecord={id,...r};const d=r.data;this.historyStart=historyFloor(d);this.finishObservations=d.finishObservations||null;this.deviationConvention=d.deviationConvention||'finish-minus-plan';const observationDay=this.finishObservations?.day,firstFloor=observationDay&&observationDay<this.historyStart?observationDay:this.historyStart;for(const k of ['a','b']){const floor=k==='a'?firstFloor:this.historyStart;this.el(k).min=floor;if(this.el(k).value<floor)this.el(k).value=floor;}this.panel.querySelector('[data-cut-history]').textContent=this.historyStart===START?'История с 17.11.2026':'Новая редакция: история с '+fmt(this.historyStart);this.base=d.items?Object.entries(d.items).map(([id,[start,finish]])=>({id,start,finish})):this.o.normalize(copy(d.state),today());this.baseLabel=this.el('base').selectedOptions[0]?.textContent||'Без базы';}
 async bases(){const sid=this.o.id(),id=await this.o.baseId();if(sid!==this.o.id())return;this.sid=sid;const list=id?await this.query(this.o.client.from('gpr_items').select('id,label:data->>label,date:data->>date').eq('schedule_id',sid).eq('kind','meta').eq('id',id)):[];this.el('base').innerHTML=list.map(r=>`<option value="${esc(r.id)}">${esc(r.label||r.date||'Базовый план')}</option>`).join('');this.el('base').disabled=true;await this.loadBase();}
 async state(day,force=false){if(this.finishObservations?.day===day)return {available:false,observationOnly:true,finishObservation:this.finishObservations,day};if(day<(this.historyStart||START))return {available:false,day,reason:'Предыдущая редакция исключена из сравнения'};const key=this.o.id()+'/'+day;if(!force&&this.cache.has(key))return this.cache.get(key);const request=this.query(this.o.client.rpc('gpr_cut_state',{p_schedule:this.o.id(),p_day:day}));this.cache.set(key,request);try{return await request;}catch(e){this.cache.delete(key);throw e;}}
 async load(force=false){this.restoreColumns();const seq=++this.sequence,sid=this.o.id();try{this.pending=true;this.volumes?.clear();this.el('refresh').disabled=true;this.el('notice').textContent='Восстанавливаю состояния графика…';await this.bases();if(seq!==this.sequence||sid!==this.o.id())return;const a=this.el('a').value,b=this.el('b').value;validateDates(a,b);const [x,y,edits]=await Promise.all([this.state(a,force),a===b?this.state(a,false):this.state(b,force),this.canSeeAdjustments()?this.query(this.o.client.from('gpr_items').select('id,data,updated_at').eq('schedule_id',sid).eq('kind','meta').like('id','cut-adjustment-%').order('updated_at').order('id')):[]]);if(seq!==this.sequence||sid!==this.o.id())return;this.edits=this.canSeeAdjustments()?edits.map(x=>({...x.data,recordId:x.id})):[];this.states={a,b,x,y};this.pending=false;this.render();}catch(e){if(seq===this.sequence){this.pending=false;this.error(e);}}finally{if(seq===this.sequence)this.el('refresh').disabled=false;}}
 clearPrivateAdjustments(){
  this.edits=[];
  document.querySelectorAll('.cut-private-dialog').forEach(dialog=>dialog.remove());
  if(document.querySelector('#printRoot .report-dynamics'))root.GPR_REPORT.close(document);
  if(this.active)this.render();
 }
 canSeeAdjustments(){return this.o.canSeeAdjustments?.()===true;}
 useAdjustments(){return this.canSeeAdjustments()&&this.el('adjusted').checked;}
 canComment(){return !!this.o.saveComment&&this.o.canEdit()&&this.states?.b===today()&&!!this.states.y.available;}
 rows(){if(!this.states)return[];const {a,b,x,y}=this.states,raw=x.available?this.o.normalize(copy(x.state),a):[],now=y.available?this.o.normalize(copy(y.state),b):[];let all=comparison(raw,now,this.base,this.edits,a,b,this.useAdjustments());if(!x.available||!y.available)all=all.map(t=>({...t,added:false,removed:false}));all=applyFinishObservation(all,x.finishObservation,this.deviationConvention,this.useAdjustments()?this.edits:[],this.el('base').value,a);
 const filterState=y.available?y.state:x.available?x.state:null;if(!filterState)return[];const visible=this.o.visible(copy(filterState));const allowed=new Set(visible.map(t=>typeof t==='string'?t:t.id));
 // Also retain removed positions that pass the same filters in the earlier state.
 if(x.available)for(const t of this.o.visible(copy(x.state)))allowed.add(typeof t==='string'?t:t.id);
 const visibleBy=new Map(visible.filter(t=>typeof t!=='string').map(t=>[t.id,t]));all=all.filter(t=>allowed.has(t.id)).map(t=>({...t,depth:visibleBy.get(t.id)?.depth??t.depth}));const priority=new Map(visible.map((t,i)=>[typeof t==='string'?t:t.id,i]));all.sort((x,y)=>(priority.get(x.id)??100000+x.order)-(priority.get(y.id)??100000+y.order));
 if(this.el('changes').checked){const keep=new Set(all.filter(t=>!t.summary&&(t.change!==0||t.added||t.removed||t.correctionDelta||t.correctionDeltaAfter)).map(t=>t.id));const by=new Map(all.map(t=>[t.id,t]));for(const id of [...keep]){const seen=new Set;for(let p=by.get(id)?.parent;p&&!seen.has(p);p=by.get(p)?.parent){keep.add(p);seen.add(p);}}all=all.filter(t=>keep.has(t.id));}
 return all;
 }
 metricRows(){if(!this.states?.y.available)return [];const source=this.o.metricRows?this.o.metricRows(copy(this.states.y.state)):this.o.normalize(copy(this.states.y.state)),base=new Map(this.base.map(t=>[t.id,t]));return source.map(t=>({...t,baseStart:base.get(t.id)?.start||null,baseFinish:base.get(t.id)?.finish||null}));}
 displayRows(forPrint=false){
  const rows=this.rows(),parking=this.o.isParking?.();
  if(!(forPrint&&parking)&&document.getElementById('rowMode')?.value==='flat')return rows.filter(t=>!t.summary);
  if(parking)return parkingStructure(rows);
  return this.o.id()==='combined-main'?root.GPR_REPORT.combinedRows(rows,this.metricRows()):compactStructure(rows);
 }
 shownRows(){const rows=this.displayRows(),by=new Map(rows.map(t=>[t.id,t]));return rows.filter(t=>{const seen=new Set;for(let p=t.parent;p&&!seen.has(p);p=by.get(p)?.parent){if(this.closed.has(p))return false;seen.add(p);}return true;});}
 render(){if(!this.active||this.pending)return;this.el('comment').checked=!!this.columns.comment;this.el('private-tools').hidden=!this.canSeeAdjustments();this.el('archive').hidden=!this.o.archiveTasks||!this.o.canEdit();if(!this.states){this.volumes?.clear();this.o.host.innerHTML='<p class="m-empty">Выберите две даты и нажмите «Сравнить».</p>';return;}const {a,b,x,y}=this.states,source=[...(x.available?this.o.normalize(copy(x.state)):[]),...(y.available?this.o.normalize(copy(y.state)):[])];this.o.updateFilters?.(source);const excluded=this.printExclusions(),rows=this.shownRows(),edits=rows.filter(t=>t.before?.correction||t.after?.correction||t.finishObservation?.correction).length,o={firstDate:a,secondDate:b,cutColumns:{...this.columns,correction:this.canSeeAdjustments()&&this.columns.correction},deviationConvention:this.deviationConvention,editComment:this.canComment(),editDeviation:this.canSeeAdjustments()&&!!this.baseRecord&&this.o.canEdit(),by:new Map(this.rows().map(t=>[t.id,t]))},numbered=new Map(root.GPR_REPORT.dependencyRows(rows,source).map(t=>[t.id,t.reportNumber])),cols=cutColumns(o),total=cols.reduce((n,c)=>n+c.width,0)+6;
 this.el('notice').textContent=[x.observationOnly?'На '+shortFmt(a)+' доступны отклонения окончания из Excel; исторические даты и готовность отсутствуют.':!x.available?'На '+fmt(a)+' нет сохранённого состояния.':'',!y.available?'На '+fmt(b)+' нет сохранённого состояния.':'',(this.deviationConvention==='plan-minus-finish'?'Знак как в Excel: минус — позже базы (красный), плюс — раньше (зелёный).':'Оба отклонения — относительно одной базы. Красный: позже; зелёный: раньше.')+' Даты незавершённых работ — текущий прогноз.',edits?'Оценка уточнена у '+edits+' строк; исходные записи сохранены.':'',this.canSeeAdjustments()&&!this.useAdjustments()?'Уточнения отключены.':''].filter(Boolean).join(' ');
 const metricsRows=this.metricRows();
 this.volumes?.render(metricsRows);
 root.GPR_WORKSPACE?.renderMetrics(metricsRows,{id:this.o.id(),asOf:b,previousDay:a,historyStart:this.historyStart,previous:x.available?this.o.normalize(copy(x.state)):[],previousAvailable:!!x.available});
 if(!x.available){const prior=document.querySelector('#selectionMetrics .selection-metric-values>div:nth-child(2)');if(prior){prior.innerHTML='<small>Сравнение</small><strong>'+shortFmt(a)+' → '+shortFmt(b)+'</strong>';prior.title='Историческая готовность отсутствует; доступны только импортированные отклонения.';}}
 this.o.host.innerHTML=`<table class="cut-dynamics cut-compact cut-clean" style="min-width:${Math.max(600,cols.length*100)}px"><colgroup><col style="width:36px"><col style="width:${300/total}%">${cols.map(c=>`<col style="width:${100*c.width/total}%">`).join('')}<col style="width:${300/total}%"></colgroup><thead><tr><th class="cut-print-select"><input type="checkbox" data-cut-print-all aria-label="Печатать все работы выборки" title="Выбрать все работы для печати"></th><th class="cut-work-number">№</th>${cols.map(c=>`<th data-cut-column="${c.key}">${esc(c.label)}</th>`).join('')}<th aria-label="Действия">⋯</th></tr></thead><tbody>${rows.map(t=>t.summary?`<tr class="cut-summary cut-level-${t.reportLevel??0}"><th colspan="${cols.length+3}"><button class="cut-collapse" data-collapse-cut="${esc(t.id)}" aria-expanded="${!this.closed.has(t.id)}">${this.closed.has(t.id)?'▸':'▾'} ${esc(t.name)}</button></th></tr>`:`<tr class="cut-row-${taskStatus(t,b).kind} ${excluded.has(t.id)?'cut-no-print':''}"><td class="cut-print-select"><input type="checkbox" data-cut-print="${esc(t.id)}" ${excluded.has(t.id)?'':'checked'} aria-label="Печатать № ${esc(numbered.get(t.id)||'')} ${esc(t.name)}"></td><td class="cut-work-number">${esc(numbered.get(t.id)||'')}</td>${cols.map(c=>cutCell(t,c.key,o)).join('')}<td class="cut-actions"><details class="cut-row-menu"><summary aria-label="Действия: ${esc(t.name)}">⋯</summary><div><button type="button" data-card-cut="${esc(t.id)}">Карточка работы</button><button type="button" data-history-cut="${esc(t.id)}">История изменений</button>${t.removed&&this.o.archiveTasks&&this.o.canEdit()?`<button type="button" data-restore-cut="${esc(t.id)}">Восстановить работу</button>`:''}${this.o.canEdit()&&!t.removed?`${this.canSeeAdjustments()?`<button type="button" data-adjust-cut="${esc(t.id)}">Уточнить даты среза</button>`:''}${this.baseRecord?`<button type="button" data-base-cut="${esc(t.id)}">Изменить базовые даты</button>`:''}`:''}</div></details></td></tr>`).join('')}</tbody></table>${!rows.length?'<p class="m-empty">Нет работ для выбранных дат и фильтров.</p>':''}`;
 this.bindPrintSelection();
 this.o.host.querySelectorAll('[data-comment-cut]').forEach(el=>el.onclick=()=>this.editComment(el.dataset.commentCut));
 this.o.host.querySelectorAll('[data-deviation-cut]').forEach(el=>el.onclick=()=>this.editDeviation(el.dataset.deviationCut));
 this.o.host.querySelectorAll('[data-restore-cut]').forEach(el=>el.onclick=()=>{el.closest('details').open=false;this.o.archiveTasks(el.dataset.restoreCut);});
 this.o.host.querySelectorAll('[data-base-cut]').forEach(el=>el.onclick=()=>{
  el.closest('details').open=false;
  this.editBaseline(el.dataset.baseCut);
 });
 this.o.host.querySelectorAll('[data-collapse-cut]').forEach(el=>el.onclick=()=>{const id=el.dataset.collapseCut;this.closed.has(id)?this.closed.delete(id):this.closed.add(id);this.render();});this.o.host.querySelectorAll('[data-adjust-cut]').forEach(el=>el.onclick=()=>{el.closest('details').open=false;this.edit(el.dataset.adjustCut);});this.o.host.querySelectorAll('[data-history-cut]').forEach(el=>el.onclick=()=>{el.closest('details').open=false;this.details(el.dataset.historyCut);});this.o.host.querySelectorAll('[data-card-cut]').forEach(el=>el.onclick=()=>{el.closest('details').open=false;const t=this.rows().find(t=>t.id===el.dataset.cardCut);if(t?.after&&this.o.openTask)this.o.openTask(t.id);else this.details(el.dataset.cardCut);});this.o.host.querySelectorAll('.cut-row-menu').forEach(el=>el.ontoggle=()=>{if(el.open)this.o.host.querySelectorAll('.cut-row-menu').forEach(other=>{if(other!==el)other.open=false;});});
 }
 bindPrintSelection(){const excluded=this.printExclusions(),works=this.rows().filter(t=>!t.summary),count=works.filter(t=>!excluded.has(t.id)).length,all=this.o.host.querySelector('[data-cut-print-all]');if(all){all.checked=works.length>0&&count===works.length;all.indeterminate=count>0&&count<works.length;all.onchange=()=>{for(const t of works)all.checked?excluded.delete(t.id):excluded.add(t.id);this.saveColumns();this.render();};}const badge=this.panel.querySelector('[data-cut-print-count]');if(badge)badge.textContent='В печать: '+count+' из '+works.length;this.o.host.querySelectorAll('[data-cut-print]').forEach(el=>el.onchange=()=>{el.checked?excluded.delete(el.dataset.cutPrint):excluded.add(el.dataset.cutPrint);el.closest('tr').classList.toggle('cut-no-print',!el.checked);this.saveColumns();this.bindPrintSelection();});}
 customizeColumns(){const dialog=document.createElement('dialog');dialog.className='cut-edit-dialog';const cols=cutColumns({firstDate:this.states?.a,secondDate:this.states?.b,deviationConvention:this.deviationConvention,cutColumns:Object.fromEntries(Object.keys(DEFAULT_COLUMNS).map(k=>[k,true]))});dialog.innerHTML='<form><h2>Столбцы среза</h2><p>Основной вид — как в отчёте. Исторические окончания и динамику можно включить для проверки.</p>'+cols.filter(c=>c.key!=='name'&&(c.key!=='correction'||this.canSeeAdjustments())).map(c=>`<label><input type="checkbox" name="${c.key}" ${this.columns[c.key]?'checked':''}> ${esc(c.label)}</label>`).join('')+'<button type="button" class="btn" data-default-columns>По умолчанию</button> <button type="submit" class="btn dark">Применить</button></form>';document.body.append(dialog);const close=()=>{dialog.close();dialog.remove();};dialog.addEventListener('cancel',()=>dialog.remove());dialog.querySelector('[data-default-columns]').onclick=()=>{this.columns={...SCREEN_COLUMNS};this.saveColumns();close();this.render();};dialog.querySelector('form').onsubmit=e=>{e.preventDefault();for(const input of dialog.querySelectorAll('input'))this.columns[input.name]=input.checked;this.saveColumns();close();this.render();};dialog.showModal();}
 details(id){const t=this.rows().find(t=>t.id===id);if(!t)return;const {a,b}=this.states,dialog=document.createElement('dialog');dialog.className='cut-edit-dialog cut-history-dialog cut-private-dialog';const entries=[{label:'Базовый план',row:t.base},{label:'Срез на '+shortFmt(a),row:t.before},{label:'Срез на '+shortFmt(b),row:t.after}];dialog.innerHTML=`<h2>${esc(t.name)}</h2><p>${esc(commentText(t))}</p><p>Выбранные состояния и сохранённые уточнения. Текущий график и база здесь не изменяются.</p><table><thead><tr><th>Состояние</th><th>Начало</th><th>Окончание</th></tr></thead><tbody>${entries.map(e=>`<tr><th>${esc(e.label)}</th><td>${shortFmt(e.row?.start)}</td><td>${shortFmt(e.row?.finish)}</td></tr>`).join('')}</tbody></table><p>${esc(changeText(t))}</p>${t.finishObservation?`<p>Исходное отклонение на ${shortFmt(t.finishObservation.day)} — ${signed(t.finishObservation.original)}${t.finishObservation.column?' (из Excel)':''}.</p>`:''}${this.canSeeAdjustments()?'<h3>Уточнения оценки</h3>':''}${this.canSeeAdjustments()?(this.edits.filter(e=>e.taskId===id).map(e=>`<p><b>${shortFmt(e.day)}</b> · ${e.revoked?'Возврат исходной оценки':Object.hasOwn(e,'deviation')?signed(e.deviation):shortFmt(e.start)+' — '+shortFmt(e.finish)}<br>${esc(e.reason)}</p>`).join('')||'<p>Уточнений нет.</p>'):''}<button class="btn" type="button" data-close-history>Закрыть</button>`;document.body.append(dialog);dialog.querySelector('[data-close-history]').onclick=()=>{dialog.close();dialog.remove();};dialog.addEventListener('cancel',()=>dialog.remove());dialog.showModal();}
 async editBaseline(id){
  if(this.pending||!this.o.canEdit()||this.o.blocked?.())return;
  const row=this.rows().find(t=>t.id===id),record=this.baseRecord,scope=this.o.id();
  if(!row||row.summary||!record)return;
  const dialog=document.createElement('dialog');
  dialog.className='cut-edit-dialog';
  dialog.innerHTML=`<form><h2>Базовые даты работы</h2><p>${esc(row.name)} · ${esc(this.baseLabel)}</p>
   <label>Базовое начало <input type="date" name="start" value="${esc(date(row.base?.start)||'')}"></label>
   <label>Базовое окончание <input type="date" name="finish" value="${esc(date(row.base?.finish)||'')}" required></label>
   <p>Текущие сроки работы и связи сохранятся. Отклонения будут рассчитаны по выбранной базе.</p>
   <p role="status" data-error></p><button type="button" class="btn" data-cancel>Отмена</button>
   <button type="submit" class="btn dark">Сохранить базовые даты</button></form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),button=form.querySelector('[type=submit]');
  const close=()=>{dialog.close();dialog.remove();};
  dialog.querySelector('[data-cancel]').onclick=close;
  dialog.addEventListener('cancel',e=>{if(button.disabled)e.preventDefault();else dialog.remove();});
  form.onsubmit=async e=>{
   e.preventDefault();
   try{
    if(button.disabled)return;
    if(scope!==this.o.id()||!this.o.canEdit())throw Error('Обновите график перед сохранением.');
    const start=form.elements.namedItem('start').value||null,finish=form.elements.namedItem('finish').value;
    const data=updateBaselineDates(record.data,rowSource(row),start,finish);
    if(!data){close();return;}
    button.disabled=true;
    const updated=await this.query(this.o.client.from('gpr_items').update({data}).eq('schedule_id',scope)
     .eq('kind','meta').eq('id',record.id).eq('version',record.version).select('kind,id,data,version,updated_at'));
    if(updated.length!==1)throw Error('Базовый план изменился. Обновите срез и повторите правку.');
    close();
    try{await this.o.onBaselineChanged?.(updated[0]);}
    finally{await this.load(true);}
   }catch(e){if(dialog.isConnected){dialog.querySelector('[data-error]').textContent=e.message;button.disabled=false;}else this.error(e);}
  };
  dialog.showModal();
 }
 edit(id){if(this.pending||!this.canSeeAdjustments())return;if(!this.o.canEdit()||this.o.blocked?.())return;const row=this.rows().find(t=>t.id===id);if(!row||row.summary)return;
 const scope=this.o.id(),baseId=this.el('base').value,observed=this.states.x.observationOnly?this.states.a:null;
 const observedEdit=this.edits.filter(e=>e.taskId===id&&e.day===observed&&e.baselineId===baseId&&e.baselineFinish===date(row.base?.finish)&&Object.hasOwn(e,'deviation')).at(-1);
 const dialog=document.createElement('dialog');dialog.className='cut-edit-dialog cut-private-dialog';dialog.innerHTML=`<form><h2>Уточнение прошлой оценки</h2><p>${esc(row.name)}</p><label>Дата среза <select name="day">${[...new Set([this.states.a,this.states.b])].filter(d=>d===observed||(d===this.states.a?!!row.before:!!row.after)).map(d=>`<option value="${d}">${fmt(d)}</option>`).join('')}</select></label><p data-original></p><label>Уточнённое начало <input name="start" type="date"></label><label>Уточнённое окончание <input name="finish" type="date"></label><label hidden>Отклонение окончания, дн. <input name="deviation" type="number" step="1"></label><label>Причина уточнения <textarea name="reason" required maxlength="1000" rows="3"></textarea></label><p>Текущий график и базовый план не меняются. Исходная оценка остаётся в истории; уточнение отмечается в отчёте.</p><p role="status" data-error></p><button class="btn" type="button" data-cancel>Отмена</button> <button class="btn" type="button" data-revoke>Вернуть исходную оценку</button> <button class="btn dark" type="submit">Сохранить уточнение</button></form>`;document.body.append(dialog);const form=dialog.querySelector('form'),field=n=>form.elements.namedItem(n),close=()=>{dialog.close();dialog.remove();},fill=()=>{
  const day=field('day').value,imported=day===observed,t=day===this.states.a?row.before:row.after;
  field('start').parentElement.hidden=field('finish').parentElement.hidden=imported;
  field('deviation').parentElement.hidden=!imported;
  field('start').value=date(t?.start)||'';
  field('finish').value=date(t?.finish)||'';
  const source=this.finishObservations?.values?.[id];
  const validEdit=observedEdit&&!observedEdit.revoked&&observedEdit.baselineFinish===date(row.base?.finish)?observedEdit:null;
  field('deviation').value=imported?(validEdit?.deviation??(source&&(source.baselineFinish||null)===date(row.base?.finish)?source.value:'')):'';
  field('reason').value=(imported?validEdit:t?.correction)?.reason||'';
  dialog.querySelector('[data-original]').textContent=imported
   ?'Из Excel: '+signed(source?.value)+' · Базовое окончание: '+fmt(row.base?.finish)+' · Минус означает отставание.'
   :'Исходное окончание: '+fmt(t?.originalFinish);
 };fill();field('day').onchange=fill;dialog.querySelector('[data-cancel]').onclick=close;dialog.addEventListener('cancel',()=>dialog.remove());
 const save=async revoked=>{const button=dialog.querySelector('[type=submit]');try{if(!this.canSeeAdjustments()||!this.o.canEdit()||scope!==this.o.id()||button.disabled)return;const start=field('start').value||null,finish=field('finish').value||null,reason=field('reason').value.trim();if(!reason)throw Error('Укажите причину уточнения или возврата исходной оценки.');if(start&&finish&&start>finish)throw Error('Начало не может быть позже окончания.');const day=field('day').value;
 if(!day)throw Error('Выберите дату среза.');
 const value=field('deviation').value;
 if(day===observed&&!revoked&&(!row.base?.finish||value===''||!Number.isSafeInteger(+value)))throw Error('Укажите целое число дней для работы с базовым окончанием.');
 const correction=day===observed
  ?{deviation:revoked?null:+value,baselineId:baseId,baselineFinish:date(row.base?.finish)}
  :{start,finish};
 button.disabled=true;
 await this.query(this.o.client.from('gpr_items').insert({schedule_id:scope,kind:'meta',id:'cut-adjustment-'+crypto.randomUUID(),data:{day,taskId:id,...correction,reason,revoked,at:new Date().toISOString()}}));close();await this.load(true);}catch(e){dialog.querySelector('[data-error]').textContent=e.message;button.disabled=false;}};
 form.onsubmit=e=>{e.preventDefault();save(false);};dialog.querySelector('[data-revoke]').onclick=()=>save(true);dialog.showModal();
 }
 editComment(id){
  if(this.pending||!this.canComment()||this.o.blocked?.())return;
  const row=this.rows().find(t=>t.id===id&&!t.summary&&!t.removed&&t.after),scope=this.o.id();
  if(!row)return;
  const dialog=document.createElement('dialog');dialog.className='cut-edit-dialog';
  dialog.innerHTML=`<form><h2>Комментарий к работе</h2><p>${esc(row.name)}</p><label>Комментарий <textarea name="comment" rows="4" maxlength="4000"></textarea></label>
   <p role="status" data-error></p><button class="btn" type="button" data-cancel>Отмена</button>
   <button class="btn dark" type="submit">Сохранить</button></form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),input=form.querySelector('textarea'),submit=form.querySelector('[type=submit]');
  input.value=commentText(row);
  const close=()=>{dialog.close();dialog.remove();};
  dialog.querySelector('[data-cancel]').onclick=()=>{if(!submit.disabled)close();};
  dialog.addEventListener('cancel',e=>{if(submit.disabled)e.preventDefault();else dialog.remove();});
  form.onsubmit=async e=>{
   e.preventDefault();
   if(submit.disabled||scope!==this.o.id()||!this.canComment())return;
   const value=input.value.trim();
   if(value===commentText(row)){close();return;}
   submit.disabled=true;
   try{await this.o.saveComment(id,value);close();await this.load(true);}
   catch(err){dialog.querySelector('[data-error]').textContent=err.message;submit.disabled=false;}
  };
  dialog.showModal();
 }
 async editDeviation(id){
  if(this.pending||!this.canSeeAdjustments()||!this.baseRecord||!this.o.canEdit()||this.o.blocked?.())return;
  const row=this.rows().find(t=>t.id===id),day=this.states.a,baselineId=this.el('base').value;
  const baselineFinish=date(row?.base?.finish),scope=this.o.id();
  if(!row||row.summary||row.removed||!baselineFinish)return;
  const latest=this.edits.filter(e=>e.taskId===id&&e.day===day&&e.baselineId===baselineId&&e.baselineFinish===baselineFinish&&Object.hasOwn(e,'deviation')).at(-1);
  const edit=latest?.revoked?null:latest;
  const original=row.finishObservation?.correction?row.finishObservation.original:row.was;
  const reverse=this.deviationConvention==='plan-minus-finish';
  const dialog=document.createElement('dialog');dialog.className='cut-edit-dialog cut-private-dialog';
  dialog.innerHTML=`<form><h2>Отклонение на ${shortFmt(day)}</h2><p>${esc(row.name)} · ${esc(this.baseLabel)}</p>
   <p>Исходно на ${shortFmt(day)} — ${signed(original)}. На ${shortFmt(this.states.b)} — ${signed(row.now)}.</p>
   <label>Уточнённое отклонение, дн. <input name="deviation" type="number" step="1" value="${edit?.deviation??original??''}"></label>
   <p>Отставание указывается со знаком ${reverse?'минус':'плюс'}.</p>
   <p data-preview></p><details><summary>Пример недельного сравнения</summary><p>Было ${signed(reverse?-71:71)}, стало ${signed(reverse?-81:81)} — прогноз окончания ухудшился на 10 календарных дней. Если подтверждённая оценка на первую дату составляла ${signed(reverse?-76:76)}, после уточнения динамика составит 5 дней. В отчёте видны исходное значение и причина.</p></details>
   <label>Причина уточнения <textarea name="reason" maxlength="1000" rows="3" placeholder="Например, уточнён прогноз окончания в отчёте за прошлую неделю"></textarea></label>
   <p role="status" data-error></p><button class="btn" type="button" data-cancel>Отмена</button>
   ${edit?'<button class="btn" type="button" data-revoke>Вернуть исходное</button>':''}
   <button class="btn dark" type="submit">Сохранить уточнение</button></form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),deviation=form.elements.namedItem('deviation'),reason=form.elements.namedItem('reason'),submit=form.querySelector('[type=submit]');
  const close=()=>{dialog.close();dialog.remove();};
  function preview(){
   const value=deviation.value,change=value===''||row.now==null?null:reverse?Number(value)-row.now:row.now-Number(value);
   dialog.querySelector('[data-preview]').textContent='За период — '+changeText({change}).toLowerCase()+'.';
  }
  reason.value=edit?.reason||'';deviation.oninput=preview;preview();
  dialog.querySelector('[data-cancel]').onclick=()=>{if(!submit.disabled)close();};
  dialog.addEventListener('cancel',e=>{if(submit.disabled)e.preventDefault();else dialog.remove();});
  const save=async revoked=>{
   if(submit.disabled||scope!==this.o.id()||baselineId!==this.el('base').value||!this.canSeeAdjustments()||!this.o.canEdit())return;
   const value=deviation.value,why=reason.value.trim(),message=dialog.querySelector('[data-error]');
   if(!why){message.textContent='Укажите причину уточнения или возврата исходной оценки.';return;}
   if(!revoked&&(value===''||!Number.isSafeInteger(Number(value)))){message.textContent='Укажите целое число дней.';return;}
   submit.disabled=true;
   try{
    await this.query(this.o.client.from('gpr_items').insert({schedule_id:scope,kind:'meta',id:'cut-adjustment-'+crypto.randomUUID(),data:{day,taskId:id,baselineId,baselineFinish,deviation:revoked?null:Number(value),reason:why,revoked,at:new Date().toISOString()}}));
    this.el('adjusted').checked=true;close();await this.load(true);
   }catch(e){message.textContent=e.message;submit.disabled=false;}
  };
  form.onsubmit=e=>{e.preventDefault();save(false);};
  const revoke=dialog.querySelector('[data-revoke]');if(revoke)revoke.onclick=()=>save(true);
  dialog.showModal();
 }
 print(){if(!this.states||this.pending)return;const combined=this.o.id()==='combined-main',period=this.o.printPeriod?.(),excluded=this.printExclusions();const selected={...DEFAULT_COLUMNS,...(this.printColumns||(combined?{...this.columns,comment:true}:this.columns))},printCols=printCutColumns({combinedPrint:combined,compactDates:false,firstDate:this.states.a,secondDate:this.states.b,deviationConvention:this.deviationConvention,cutColumns:Object.fromEntries(Object.keys(DEFAULT_COLUMNS).map(k=>[k,k!=='correction'||this.canSeeAdjustments()]))});const dialog=document.createElement('dialog');dialog.className='cut-edit-dialog cut-print-drawer';const works=this.rows().filter(t=>!t.summary),numbered=new Map(root.GPR_REPORT.dependencyRows(works,this.o.normalize(copy((this.states.y.available?this.states.y:this.states.x).state))).map(t=>[t.id,t.reportNumber]));dialog.innerHTML=`<form><h2>Печать среза</h2><p>${period?'Работы по фильтру периода включены в печать автоматически. Галочками можно исключить отдельные строки.':'Галочками можно исключить отдельные работы из отчёта.'}</p><details class="cut-print-works"><summary>Работы в печати <span data-print-work-count></span></summary><input type="search" autocomplete="off" data-print-search placeholder="Номер или название работы" aria-label="Поиск работ для печати"><div class="cut-print-bulk"><button type="button" class="btn" data-select-print="yes">Выбрать найденные</button><button type="button" class="btn" data-select-print="no">Снять найденные</button></div><div class="cut-print-work-list">${works.map(t=>`<label data-print-work-row><input type="checkbox" data-print-work="${esc(t.id)}" ${excluded.has(t.id)?'':'checked'}> <span>№ ${esc(numbered.get(t.id))} · ${esc(t.name)}<small>${esc(sectionLabel(t))}</small></span></label>`).join('')}</div></details>${combined?`<label><input name="combinedSplit" type="checkbox" ${this.combinedSplit!==false?'checked':''}> Кровля и кладка вместе, Инж.здания отдельно</label><p>Здание и резервуар — в заголовках групп. Участки РЧВ выводятся в левом столбце, если включён «Раздел / захватка».</p>`:''}<label>Даты в печати <select name="dates"><option value="compact">Два интервала</option><option value="separate">Четыре столбца</option></select></label><fieldset class="cut-print-columns"><legend>Столбцы в печати</legend><label><input name="numbers" type="checkbox" checked> № работы</label>${printCols.map(c=>`<label><input type="checkbox" name="column-${c.key}" ${c.key==='name'||selected[c.key]?'checked':''} ${c.key==='name'?'disabled':''}> ${esc(c.label)}</label>`).join('')}<label><input name="predecessors" type="checkbox"> Предшественники</label><label><input name="successors" type="checkbox"> Последователи</label><button type="button" class="btn" data-screen-columns>Как на экране</button></fieldset><details class="cut-print-more"><summary>Листы и оформление</summary><label>Размер шрифта <select name="font">${[9,10,11,12].map(n=>`<option value="${n}" ${n===(this.printFontSize||9)?'selected':''}>${n} pt</option>`).join('')}</select></label><label>Заголовок <input name="title" placeholder="Автоматически по листам"></label><label>Шапка <select name="header"><option value="yes">Показывать заголовок и период</option><option value="no">Без шапки</option></select></label><label>Формат <select name="paper"><option>A3</option><option>A4</option></select></label><label>Компоновка <select name="layout"><option value="readable">Читаемый размер · автоматически больше листов</option><option value="fit">Уместить в заданное число листов</option></select></label><label><input name="overall" type="checkbox" checked> Общая готовность</label><label><input name="metrics" type="checkbox" ${combined?'':'checked'}> Остальные показатели</label><label><input name="volumes" type="checkbox" checked ${this.volumes?.model()?'':'disabled'}> План / факт по объёмам</label><label>Листов по высоте <select name="pages" disabled><option value="0">Автоматически · читаемый размер</option>${[1,2,3,4,6,8,10].map(n=>`<option value="${n}">${n}</option>`).join('')}</select></label><label><input name="fill" type="checkbox"> Увеличить строки под высоту листа</label><label><input name="remember" type="checkbox" checked> Сохранять мои настройки</label></details><p data-error role="status"></p><div class="cut-print-footer"><button class="btn" type="button" data-cancel>Закрыть</button> <button class="btn dark" type="submit">Предпросмотр печати</button></div></form>`;document.body.append(dialog);const form=dialog.querySelector('form'),v=n=>form.elements.namedItem(n),close=()=>{dialog.close();dialog.remove();this.render();};for(const [key,value] of Object.entries(this.printSettings||{})){const input=v(key);if(input){if(input.type==='checkbox')input.checked=!!value;else input.value=String(value);}}const updateWorkCount=()=>{dialog.querySelector('[data-print-work-count]').textContent=works.filter(t=>!excluded.has(t.id)).length+' / '+works.length;};updateWorkCount();const updateWork=el=>{el.checked?excluded.delete(el.dataset.printWork):excluded.add(el.dataset.printWork);if(v('remember').checked)this.saveColumns();updateWorkCount();};dialog.querySelectorAll('[data-print-work]').forEach(el=>el.onchange=()=>updateWork(el));dialog.querySelector('[data-print-search]').oninput=e=>{const q=e.target.value.toLowerCase();for(const row of dialog.querySelectorAll('[data-print-work-row]'))row.hidden=!row.textContent.toLowerCase().includes(q);};dialog.querySelectorAll('[data-select-print]').forEach(el=>el.onclick=()=>{for(const row of dialog.querySelectorAll('[data-print-work-row]'))if(!row.hidden){const input=row.querySelector('input');input.checked=el.dataset.selectPrint==='yes';updateWork(input);}});v('pages').disabled=v('layout').value==='readable';dialog.querySelector('[data-screen-columns]').onclick=()=>{for(const c of printCols)v('column-'+c.key).checked=c.key==='name'||!!this.columns[c.key];};v('layout').onchange=()=>v('pages').disabled=v('layout').value==='readable';dialog.querySelector('[data-cancel]').onclick=close;dialog.addEventListener('cancel',()=>{dialog.remove();this.render();});form.onsubmit=e=>{e.preventDefault();try{this.printColumns=Object.fromEntries(printCols.map(c=>[c.key,c.key==='name'||v('column-'+c.key).checked]));this.printFontSize=+v('font').value;if(combined)this.combinedSplit=v('combinedSplit').checked;this.printSettings=Object.fromEntries(['numbers','paper','layout','dates','overall','metrics','volumes','predecessors','successors','header','pages','fill'].map(k=>[k,v(k).type==='checkbox'?v(k).checked:v(k).value]));if(v('remember').checked)this.saveColumns();const {a,b}=this.states,rows=printableRows(this.displayRows(true),excluded);if(!rows.some(t=>!t.summary))throw Error('Выберите хотя бы одну работу для печати.');rows.metricRows=this.metricRows();rows.dependencyRows=this.o.normalize(copy((this.states.y.available?this.states.y:this.states.x).state));root.GPR_REPORT.preview(document,rows,{mode:'dynamics',parkingStructure:this.o.isParking?.(),compactDates:v('dates').value==='compact',showTaskNumbers:v('numbers').checked,combinedPrint:combined,profile:combined?'combined-main':undefined,combinedSplit:this.combinedSplit!==false,deviationConvention:this.deviationConvention,finishObservationDay:this.states.x.observationOnly?this.states.a:null,cutColumns:{...this.printColumns},cutFontSize:this.printFontSize,onCutFontChange:size=>{this.printFontSize=size;if(v('remember').checked)this.saveColumns();},layout:v('layout').value,showOverallProgress:v('overall').checked,showPredecessors:v('predecessors').checked,showSuccessors:v('successors').checked,showMetrics:v('metrics').checked,volumeMetrics:v('volumes').checked?this.volumes?.model():null,metricHistory:{previous:this.states.x.available?this.o.normalize(copy(this.states.x.state)):undefined,previousDay:a},today:b,title:this.o.title(),printTitleOverride:v('title').value.trim()||undefined,hideHeader:v('header').value==='no',paper:v('paper').value,start:a,end:b,firstDate:a,secondDate:b,targetPages:+v('pages').value,fillHeight:v('fill').checked,historyStart:this.historyStart,span:Math.round((time(b)-time(a))/DAY)+1});close();}catch(e){dialog.querySelector('[data-error]').textContent=e.message;}};dialog.showModal();}
}
function reportHtml(pages,o){const deps=root.GPR_REPORT.dependencyColumns(o),core=printCutColumns(o),cols=[...deps.filter(c=>c.key==='number'),...core,...deps.filter(c=>c.key!=='number')],total=cols.reduce((n,c)=>n+c.width,0),by=new Map(pages.flatMap(p=>p.rows).map(t=>[t.id,t])),opts={...o,by,printCut:true};return pages.map((p,i)=>`<section class="report-page report-mockup report-dynamics report-compact-cut ${o.compactDates||o.combinedPrint||o.parkingStructure?'report-combined':''} ${o.layout==='fit'?'':'report-protect-font'} ${o.hideHeader?'no-report-header':''}" data-paper="${esc(o.paper)}" style="--cut-font:${cutFontSize(o)}pt;--cut-print-scale:${cutPrintScale(o)/100}"><header><div><span class="report-eyebrow">СРЕЗ / ДИНАМИКА</span>${root.GPR_REPORT.printHeading(o)}</div><div class="report-period">${shortFmt(o.firstDate)} — ${shortFmt(o.secondDate)}</div></header>${root.GPR_REPORT.overallProgressHtml(o)}${root.GPR_REPORT.reportMetricsHtml(o)}${o.volumeMetrics&&p.rows.some(t=>o.volumeMetrics.ids.includes(t.id))?root.GPR_CUT_VOLUMES.table(o.volumeMetrics):''}<div class="report-calendar-wrap"><table class="report-table cut-dynamics"><colgroup>${cols.map(c=>`<col style="width:${100*c.width/total}%">`).join('')}</colgroup><thead><tr>${cols.map(c=>`<th><span class="report-column-title">${esc(c.key==='section'&&root.GPR_REPORT.isCombinedPrint(o)&&p.rows.every(t=>t.summary||isReservoirCutRow(t))?'Участок':c.label)}</span></th>`).join('')}</tr></thead><tbody>${p.rows.map(t=>t.summary?`<tr class="report-group ${o.compactDates||o.combinedPrint||o.parkingStructure?'report-level-'+(t.reportLevel??0):''}" data-report-id="${esc(t.id)}" data-continued="${t.continued?1:0}"><th colspan="${cols.length}">${esc(t.name)}${t.continued?' · продолжение':''}</th></tr>`:`<tr class="cut-row-${taskStatus(t,o.secondDate).kind}" data-report-id="${esc(t.id)}">${cols.map(c=>['number','predecessors','successors'].includes(c.key)?root.GPR_REPORT.dependencyCell(t,c.key):cutCell(t,c.key,opts)).join('')}</tr>`).join('')}</tbody></table></div>${root.GPR_REPORT.pageFooter(`${o.deviationConvention==='plan-minus-finish'?'Минус (красный) — позже базы; плюс (зелёный) — раньше.':'Красный — позже базы; зелёный — раньше.'} ${o.finishObservationDay?'На '+shortFmt(o.finishObservationDay)+' — данные об отклонениях без исторических дат. ':''}Даты незавершённых работ — текущий прогноз.${esc(root.GPR_REPORT.dependencyLegend(o))}`,(p.combinedPageIndex??i)+1,p.combinedPageCount??pages.length)}</section>`).join('');}
function cutPrintScale(o={}){
 const value=Number(o.cutPrintScale);
 return Number.isFinite(value)?Math.max(100,Math.min(150,value)):100;
}
function cutFontSize(o={}){return [9,10,11,12].includes(+o.cutFontSize)?+o.cutFontSize:9;}
function printPlan(rows,start,end,paper='A3',span,targetPages=0,o={}){if(root.GPR_REPORT.isCombinedPrint(o)&&!o._combinedBatch)return root.GPR_REPORT.combinedPlan(rows,start,end,paper,span,'dynamics',targetPages,o,(rs,a,b,p,s,m,n,opts)=>printPlan(rs,a,b,p,s,n,opts));
 const a=time(start),b=time(end);if(!Number.isFinite(a+b)||b<a||b-a>730*DAY)throw Error('Выберите период от 1 до 730 дней.');if(!rows.length)throw Error('В выборке нет строк для печати.');
 const core=printCutColumns(o),deps=root.GPR_REPORT.dependencyColumns(o),cols=[...core,...deps],total=cols.reduce((n,c)=>n+c.width,0),scale=cutPrintScale(o)/100,mm=(root.GPR_REPORT.sheetSize(paper,o.orientation).width-6)/scale,font=cutFontSize(o),by=new Map(rows.map(t=>[t.id,t])),budget=o.cutBodyBudgetMM||root.GPR_REPORT.sheetSize(paper,o.orientation).height-(paper==='A4'?70:77);
 const height=t=>{if(o.cutRowHeights?.has(t.id))return o.cutRowHeights.get(t.id);if(t.summary)return 7*scale;return scale*Math.max(7,...cols.map(c=>{if(c.key==='number')return 7;let value=['predecessors','successors'].includes(c.key)?(t[c.key==='predecessors'?'reportPredecessors':'reportSuccessors']||[]).map(p=>p.label||p.id).join('\n'):cutCell(t,c.key,{...o,by,printCut:true}).replace(/<[^>]+>/g,' ');const chars=Math.max(5,mm*c.width/total/(font*.3528*.5));return value.split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(l.length/chars)),0)*font*.3528*1.25+2;}));};
 const ancestors=t=>{const out=[],seen=new Set;for(let p=by.get(t.parent);p&&!seen.has(p.id);p=by.get(p.parent)){out.unshift({...p,continued:true});seen.add(p.id);}return out;};let parts=[],chunk=[],used=0;
 const flush=()=>{if(chunk.some(t=>!t.summary)){parts.push(chunk);chunk=[];used=0;}};
 for(let i=0;i<rows.length;i++){const t=rows[i],need=height(t)+(t.summary&&rows[i+1]?height(rows[i+1]):0);if(chunk.length&&used+need>budget){flush();if(!t.summary){chunk=ancestors(t);used=chunk.reduce((n,t)=>n+height(t),0);}}chunk.push(t);used+=height(t);}
 if(chunk.some(t=>!t.summary))parts.push(chunk);else if(!parts.length)parts.push(chunk);
 return root.GPR_REPORT.markContinuations(parts.map(rs=>({start:a,end:b,rows:rs})));
}
function repaginate(document,rows,o){const rootEl=document.getElementById('printRoot');if(o.mode!=='dynamics'||o.layout==='fit')return rootEl.querySelectorAll('.report-page').length;
 root.GPR_REPORT.clearAutoSpacing(rootEl);let count=0;
 for(let pass=0;pass<3;pass++){const pages=[...rootEl.querySelectorAll('.report-page')],heights=new Map;let budget=Infinity;
  for(const page of pages){const unit=page.offsetWidth/root.GPR_REPORT.sheetSize(page.dataset.paper,o.orientation).width;if(!unit)continue;const outer=['header','.report-meta','.report-legend','footer','.report-metrics','.report-overall-progress','.cut-volume-table'].reduce((n,k)=>{const e=page.querySelector(k);if(!e)return n;const cs=document.defaultView.getComputedStyle(e);return n+e.getBoundingClientRect().height+(k==='footer'?0:parseFloat(cs.marginTop)||0)+(parseFloat(cs.marginBottom)||0);},0);budget=Math.min(budget,(root.GPR_REPORT.sheetSize(page.dataset.paper,o.orientation).height-(page.dataset.paper==='A4'?9:13))-(outer+page.querySelector('thead').getBoundingClientRect().height)/unit-4);for(const tr of page.querySelectorAll('tbody tr'))heights.set(tr.dataset.reportId,Math.max(heights.get(tr.dataset.reportId)||0,tr.getBoundingClientRect().height/unit));}
  if(!Number.isFinite(budget))return pages.length;const source=o.showPredecessors||o.showSuccessors?root.GPR_REPORT.dependencyRows(rows,o.dependencyRows||rows):rows,planned=printPlan(source,o.start,o.end,o.paper,o.span,0,{...o,cutRowHeights:heights,cutBodyBudgetMM:budget*(o.autoSpacing===false||o.fillHeight?1:.97)}),signature=ps=>ps.map(p=>p.rows.map(t=>t.id+(t.continued?'~':'')).join(',')).join('|'),current=pages.map(p=>({rows:[...p.querySelectorAll('tbody tr')].map(tr=>({id:tr.dataset.reportId,continued:tr.dataset.continued==='1'}))}));count=planned.length;if(signature(current)===signature(planned))break;root.GPR_REPORT.replacePages(rootEl,root.GPR_REPORT.html(planned,o));
 }return count;
}

async function scheduleUrl(client,id){let mock=['mockup-block2','finishing-main','parking-main','lifts-main'].includes(id);if(id!=='facade-main'&&!mock){const r=await client.from('gpr_items').select('profile:data->>profile').eq('schedule_id',id).eq('kind','meta').eq('id','settings').single();if(r.error)throw r.error;mock=r.data.profile==='mockup';}return (mock?'mockup.html':'./')+'?v=20261123-progress5&schedule='+encodeURIComponent(id);}
root.GPR_CUTS={setTaskComment,cutPrintScale,updateBaselineDates,SCREEN_COLUMNS,compactStructure,parkingStructure,printableRows,statusOptions,validStatus,displayProgress,syncTaskCompletion,setManualProgress,setTaskStatus,applyFinishObservation,deviationClass,cutFontSize,printPlan,repaginate,DEFAULT_COLUMNS,cutColumns,taskStatus,sectionLabel,cutCell,START,Controller,comparison,adjusted,delta,validateDates,historyFloor,reportHtml,scheduleUrl};if(typeof module!=='undefined')module.exports=root.GPR_CUTS;
})(typeof window!=='undefined'?window:globalThis);







