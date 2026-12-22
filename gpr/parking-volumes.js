'use strict';
(function(root){
const DAY=86400000,esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),stamp=n=>new Date(n).toISOString().slice(0,10),time=s=>/^\d{4}-\d\d-\d\d/.test(String(s||''))?Date.parse(String(s).slice(0,10)+'T00:00:00Z'):NaN,fmt=s=>s?String(s).slice(8,10)+'.'+String(s).slice(5,7)+'.'+String(s).slice(2,4):'—',nf=(n,d=1)=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:d}),sum=xs=>xs.reduce((n,x)=>n+x,0);
const dailySpans=[1,14,28,35,40,45];
const periodScroll=new WeakMap;
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Moscow'});
const names={concrete:'Бетон',anchors:'Устройство анкеров',tension:'Натяжение анкеров',piles:'Сваи'},state={panel:'summary',kind:'anchors',day:'',span:14,remaining:false,foundationRate:1,aboveRate:.5};
function classify(t){if(t.summary||t.ms)return null;const n=(t.name||'').toLowerCase().replace(/ё/g,'е'),section=(t.section||'').toLowerCase();if(/натяжен.*анкер/.test(n))return {kind:'tension',unit:'шт.',integer:true};if(/(?:устройств|бурен|монтаж).*анкер/.test(n))return {kind:'anchors',unit:'шт.',integer:true};if(/устройств.*(?:бнс|бсс|сва)/.test(n))return {kind:'piles',unit:'шт.',integer:true};if(section==='монолит'&&/бетон.*подготов|\bфп\b|фп(?:\s|$)|фундаментн.*плит|горизонтальн|вертикальн|парапет|плит.*перекры|колонн|стен/.test(n)){const foundation=/бетон.*подготов|фп(?:\s|$)|фундаментн.*плит/.test(n);return {kind:'concrete',unit:'м³',integer:false,foundation,horizontal:foundation||/горизонтальн|плит.*перекры/.test(n)};}return null;}
function volume(t){return t.vol===null||t.vol===undefined||t.vol===''?null:Number.isFinite(+t.vol)&&+t.vol>=0?+t.vol:null;}
function workingDays(a,b){const x=time(a),y=time(b),out=[];if(!Number.isFinite(x+y)||y<x||y-x>730*DAY)return out;for(let d=x;d<=y;d+=DAY)if(new Date(d).getUTCDay()!==0)out.push(stamp(d));return out;}
function distributed(total,days,integer=false){const out={};if(!days.length)return out;const units=integer?Math.round(total):total;let prior=0;days.forEach((d,i)=>{const cumulative=i===days.length-1?units:integer?Math.round(units*(i+1)/days.length):units*(i+1)/days.length;out[d]=cumulative-prior;prior=cumulative;});return out;}
function recordedQuantity(t,asOf){
 const entries=Object.entries(t.facts||{}).filter(([date])=>date<=asOf);
 return (+t.open||0)>0||entries.length?Math.max(0,(+t.open||0)+sum(entries.map(([,value])=>+value||0))):null;
}
function completed(t,asOf,progress){const v=volume(t)||0;if(t.progressMode==='percent'){const p=progress?progress(t):t.manualPercent??t.percent??0;return {amount:Math.min(v,Math.max(0,v*(+p||0)/100)),basis:'по готовности'};}const recorded=recordedQuantity(t,asOf);if(recorded!==null)return {amount:Math.min(v,recorded),basis:'по записям объёма'};return {amount:Math.min(v,Math.max(0,v*(progress?progress(t):+t.percent||0)/100)),basis:'по готовности'};}
function allocation(t,o={}){const type=classify(t),v=volume(t),warnings=[];if(!type)return null;const days=workingDays(t.start,t.finish),known=v!==null;let amount=v||0,active=days,done=completed(t,o.asOf||'9999',o.progress);if(o.remaining){amount=Math.max(0,amount-done.amount);if(type.integer)amount=Math.ceil(amount-1e-9);active=days.filter(d=>d>=o.asOf);}if(!known)warnings.push('Не заполнен объём');if(!days.length)warnings.push('Нет рабочих дней в сроках');if(o.remaining&&amount>0&&!active.length)warnings.push('Срок прошёл: остаток некуда распределить');const daily={};if(known&&active.length){if(type.horizontal)daily[active.at(-1)]=amount;else Object.assign(daily,distributed(amount,active,type.integer));}const shifted=type.horizontal&&days.length&&days.at(-1)!==String(t.finish).slice(0,10);if(shifted)warnings.push('Окончание в воскресенье: заливка показана в последний рабочий день, '+fmt(days.at(-1)));const rate=type.foundation?(+o.foundationRate||1):(+o.aboveRate||.5),labour=type.kind==='concrete'&&known&&days.length?distributed(v/rate,days):{};return {t,...type,volume:v,known,days,active,amount,done,rate: type.kind==='concrete'?rate:null,daily,labour,warnings,shifted,tempo:active.length?amount/active.length:null};}
function monthsBetween(a,b){const out=[],start=time(a),end=time(b);if(!Number.isFinite(start+end)||end<start)return out;for(let d=new Date(start),y=d.getUTCFullYear(),m=d.getUTCMonth(),n=0;n<25;n++){const first=Date.UTC(y,m,1);if(first>end)break;const last=Date.UTC(y,m+1,0),key=stamp(first).slice(0,7);out.push({key,first:stamp(first),last:stamp(last),label:new Date(first).toLocaleDateString('ru-RU',{month:'short',year:'numeric',timeZone:'UTC'}),workdays:workingDays(stamp(first),stamp(last)).length});m++;}return out;}
function interval(tasks,label){const rows=tasks.filter(t=>Number.isFinite(time(t.start)+time(t.finish))),starts=rows.map(t=>String(t.start).slice(0,10)).sort(),ends=rows.map(t=>String(t.finish).slice(0,10)).sort(),start=starts[0],finish=ends.at(-1),days=start&&finish?Math.round((time(finish)-time(start))/DAY)+1:null;return {label,start,finish,days,months:days==null?null:days/30.4375};}
function analyze(tasks,o={}){const entries=tasks.map(t=>allocation(t,o)).filter(Boolean),concrete=entries.filter(e=>e.kind==='concrete'),bounds=interval(concrete.map(e=>e.t),'Весь монолит'),months=monthsBetween(bounds.start,bounds.finish),zones=[];for(const e of concrete){const zone=e.t.zone||'Без захватки';if(!zones.includes(zone))zones.push(zone);}zones.sort((a,b)=>a.localeCompare(b,'ru',{numeric:true}));const monthly=zones.map(zone=>{const es=concrete.filter(e=>(e.t.zone||'Без захватки')===zone);return {zone,volume:sum(es.filter(e=>e.known).map(e=>e.volume)),missing:es.filter(e=>!e.known).length,months:months.map(m=>{const key=m.key,plan=sum(es.map(e=>sum(Object.entries(e.daily).filter(([d])=>d.startsWith(key)).map(([,v])=>v)))),labour=sum(es.map(e=>sum(Object.entries(e.labour).filter(([d])=>d.startsWith(key)).map(([,v])=>v)))),facts=es.flatMap(e=>Object.entries(e.t.facts||{}).filter(([d])=>d.startsWith(key)&&d<=(o.asOf||'9999')));return {key,plan,labour,people:labour/m.workdays,fact: facts.length?sum(facts.map(([,v])=>+v||0)):null};})};});const coverage=Object.keys(names).map(kind=>({kind,total:entries.filter(e=>e.kind===kind).length,filled:entries.filter(e=>e.kind===kind&&e.known).length,volume:sum(entries.filter(e=>e.kind===kind&&e.known).map(e=>e.volume))}));return {entries,concrete,months,monthly,coverage,intervals:[bounds,interval(concrete.filter(e=>e.foundation).map(e=>e.t),'Бетонная подготовка + ФП'),interval(concrete.filter(e=>!e.foundation).map(e=>e.t),'Конструктив выше ФП')]};}
function coverageHtml(model){return '<div class="pa-coverage">'+model.coverage.filter(x=>x.total).map(x=>'<span class="'+(x.filled<x.total?'pa-incomplete':'')+'">'+esc(names[x.kind])+': объём '+x.filled+' / '+x.total+' работ</span>').join('')+'</div>'+ (model.concrete.some(e=>e.shifted)?'<p class="pa-note">У '+model.concrete.filter(e=>e.shifted).length+' горизонтальных работ окончание в воскресенье. План заливки показан в предыдущий рабочий день; даты графика сохранены.</p>':'');}
function intervalHtml(model){return '<h2>Укрупнённые сроки монолита</h2><table class="pa-table pa-summary"><thead><tr><th>Этап</th><th>Мес. ≈</th><th>Дней</th><th>Начало</th><th>Окончание</th></tr></thead><tbody>'+model.intervals.map(x=>'<tr><th>'+x.label+'</th><td title="Длительность / 30,4375">'+(x.days==null?'—':nf(x.months))+'</td><td>'+(x.days??'—')+'</td><td>'+fmt(x.start)+'</td><td>'+fmt(x.finish)+'</td></tr>').join('')+'</tbody></table><p class="pa-note">Календарные дни включительно: от первого начала до последнего окончания, с учётом перерывов. Месяцы — дни / 30,4375. Установка кранов не включена.</p>';}
function monthlyHtml(model,people=false){if(!model.months.length)return '<p>Нет сроков для помесячного расчёта.</p>';const title=people?'Средняя численность рабочих, чел.':'План бетона по месяцам, м³',cols=model.months,field=people?'people':'plan',totals=cols.map((m,i)=>sum(model.monthly.map(z=>z.months[i][field]))),fact=cols.map((m,i)=>{const known=model.monthly.map(z=>z.months[i].fact).filter(x=>x!==null);return known.length?sum(known):null;});return '<h2>'+title+'</h2><div class="pa-scroll"><table class="pa-table pa-months"><thead><tr><th>Захватка / месяц</th>'+cols.map(m=>'<th>'+esc(m.label)+'</th>').join('')+(!people?'<th>Всего</th>':'')+'</tr></thead><tbody>'+model.monthly.map(z=>'<tr><th>'+esc(z.zone)+(z.missing?' <small>Нет объёма: '+z.missing+'</small>':'')+'</th>'+z.months.map(m=>'<td>'+nf(m[field],people?1:2)+'</td>').join('')+(!people?'<td>'+nf(z.volume,2)+'</td>':'')+'</tr>').join('')+'<tr class="pa-total"><th>ИТОГО план</th>'+totals.map(n=>'<td>'+nf(n,people?1:2)+'</td>').join('')+(!people?'<td>'+nf(sum(model.monthly.map(z=>z.volume)))+'</td>':'')+'</tr>'+(!people?'<tr class="pa-fact-total"><th>ИТОГО факт по записям</th>'+fact.map(n=>'<td>'+(n===null?'—':nf(n))+'</td>').join('')+'<td>'+ (fact.every(n=>n===null)?'—':nf(sum(fact.filter(n=>n!==null))))+'</td></tr>':'')+'</tbody></table></div><p class="pa-note">'+(people?'Человеко-дни по срокам работы / все рабочие дни месяца. Воскресенья исключены. Выработка: БП и ФП — '+nf(state.foundationRate)+' м³/чел.-день; выше ФП — '+nf(state.aboveRate)+' м³/чел.-день. Итог рассчитан до округления.':'Горизонтальные конструкции — весь объём в последний рабочий день. Вертикальные и парапеты — равномерно по рабочим дням. «—» в факте означает отсутствие дневных записей, а не нулевое выполнение; исходный выполненный объём без даты не распределяется по месяцам.')+'</p>';}
function selectedKinds(){return state.kinds??(state.kind==='all'?Object.keys(names):[state.kind]);}
function dailyGroups(data){
 return Object.keys(names).flatMap(kind=>{
  const entries=data.entries.filter(e=>e.kind===kind);
  return entries.length?[{...data,kind,entries,label:names[kind],unit:entries[0].unit}]:[];
 });
}
function dailyHeading(group,days=group.days,print=false){
 return '<h2 class="pa-kind-heading">'+esc(group.label)+' <small>'+(print?'':esc(group.unit)+' · ')+fmt(days[0])+' — '+fmt(days.at(-1))+'</small></h2>';
}
function dailyData(tasks,ctx,allKinds=false){
 const options={...state,asOf:ctx.asOf,progress:ctx.progress},kinds=new Set(selectedKinds());
 const entries=tasks.map(t=>allocation(t,options)).filter(e=>e&&(allKinds||kinds.has(e.kind)));
 const single=state.span===1,start=single?(state.singleDay||today()):(state.day||ctx.asOf);
 const days=Array.from({length:state.span},(_,i)=>stamp(time(start)+i*DAY)),end=days.at(-1);
 const visible=entries.filter(e=>{
  if(single)return allKinds||state.singleDayFilter===false||e.t.facts?.[start]!=null||e.daily[start]>0;
  const from=String(e.t.start||'').slice(0,10),to=String(e.t.finish||'').slice(0,10);
  return from<=end&&to>=start||state.remaining&&e.known&&e.amount>0&&to<start;
 });
 return {entries:visible,days,start,end};
}
const quantityColumns={total:'Всего',completed:'Выполнено',readiness:'Готовность, %',plan:'План к дате / остаток',difference:'Отклонение от плана (факт − план)',comment:'Комментарий'};
const defaultQuantityColumns={total:true,completed:true,readiness:false,plan:true,difference:false,comment:false};
const monthFormat=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'});
function monthHeadings(days){
 const months=new Map();
 for(const date of days){
  const key=date.slice(0,7);
  months.set(key,(months.get(key)||0)+1);
 }
 return [...months].map(([month,span],i)=>{
  const title=monthFormat.format(new Date(time(month+'-01'))).replace(/\s*г\.$/,'');
  return `<th class="pa-calendar-month${i?' pa-month-start':''}" colspan="${span}">${esc(title[0].toUpperCase()+title.slice(1))}</th>`;
 }).join('');
}
function printWidths(columns,days,single){
 const widths=single?{total:5,completed:5,readiness:5,plan:5,difference:6,comment:10}:{total:6,completed:7,readiness:7,plan:7,difference:8,comment:13};
 const fixed=[...(single?[16,6,6]:[23,8,8]),...columns.map(key=>widths[key]),single?7:10];
 const used=sum(fixed),scale=columns.includes('comment')?Math.min(1,75/used):1,calendarWidth=(100-used*scale)/days;
 return `<colgroup>${[...fixed.map(width=>width*scale),...Array(days).fill(calendarWidth)].map(width=>`<col style="width:${width}%">`).join('')}</colgroup>`;
}
function monthStart(days,index){return index>0&&days[index].slice(0,7)!==days[index-1].slice(0,7)?' pa-month-start':'';}
function printedQuantity(value,unit){
 return `<span class="pa-quantity"><strong>${nf(value,2)}</strong>&nbsp;<span>${esc(unit)}</span></span>`;
}

function dailyHtml(data,ctx,printColumns=null){
 const {entries,days,groups}=data,print=!!printColumns;
 if(!entries.length)return '<p class="pa-empty">'+(!print&&state.span===1&&state.singleDayFilter!==false?
  'На эту дату нет выбранных работ с планом или фактом. Для внеплановой записи снимите фильтр «Работы на эту дату».':
  'В этом интервале нет выбранных работ. Измените дату или вид работ.')+'</p>';
 const columns=print?Object.keys(quantityColumns).filter(key=>(printColumns[key]??defaultQuantityColumns[key])):['total','plan'];
 const planTitle=state.remaining?'Остаток':'План к '+fmt(ctx.asOf),rowspan=print?' rowspan="2"':'';
 const amountHeaders=columns.map(key=>{
  const label=key==='plan'?planTitle:key==='difference'?'Факт − план':key==='total'&&!print?'Объём':quantityColumns[key];
  return `<th class="pa-print-${key}"${rowspan}>${label}</th>`;
 }).join('');
 const dates=print?'<th class="pa-print-date" rowspan="2">Начало</th><th class="pa-print-date" rowspan="2">Окончание</th>':'';
 const headings=days.map((d,i)=>{
  const sunday=new Date(time(d)).getUTCDay();
  const classes=(sunday===0?'pa-sunday':'')+(print?' pa-calendar-day'+monthStart(days,i):'');
  return `<th class="${classes.trim()}" scope="col">${print?d.slice(8,10):fmt(d).slice(0,5)}
   ${print?'':`<small>${['вс','пн','вт','ср','чт','пт','сб'][sunday]}</small>`}</th>`;
 }).join('');
 const rowHtml=e=>{
  const task=e.t,expected=sum(Object.entries(e.daily).filter(([d])=>d<=ctx.asOf).map(([,value])=>value));
  const canEdit=!print&&ctx.canEdit&&e.known,datesText=[fmt(task.start),fmt(task.finish)];
  const workTitle=print?`<strong>${esc(task.name)}</strong>`:
   `<button type="button" class="pa-work" data-pa-work="${esc(task.id)}">${esc(task.name)}</button>`;
  const place=[task.zone,task.floor&&'Этаж '+task.floor].filter(Boolean).join(' · ');
  const screenDates=print?'':`<small>${datesText.join(' — ')}</small><small>Выполнено ${nf(e.done.amount)} ${e.unit} · ${e.done.basis}</small>`;
  const warnings=e.warnings.length?`<small class="pa-warning">${e.warnings.map(esc).join('; ')}</small>`:'';
  const dateCells=print?datesText.map(date=>`<td class="pa-print-date">${date}</td>`).join(''):'';
  const recorded=print&&(columns.includes('completed')||columns.includes('difference'))?recordedQuantity(task,ctx.asOf):null;
  const values=columns.map(key=>{
   if(key==='comment')return `<td class="pa-print-comment">${esc(task.note??task.comment??'')}</td>`;
   if(key==='total'){
    const total=e.known?(print?printedQuantity(e.volume,e.unit):nf(e.volume)+'<small>'+e.unit+'</small>'):'Нет объёма';
    return `<td class="pa-print-total">${total}</td>`;
   }
   if(key==='plan')return `<td class="pa-print-plan">${e.known?nf(state.remaining?e.amount:expected):'—'}</td>`;
   if(key==='difference'){
    const original=state.remaining?allocation(task):e;
    const plan=state.remaining?sum(Object.entries(original.daily).filter(([date])=>date<=ctx.asOf).map(([,value])=>value)):expected;
    const delta=recorded==null||!original.known||!original.days.length?null:Math.round((recorded-plan)*100)/100;
    const color=delta<0?' pa-delta-late':delta>0?' pa-delta-ahead':'';
    return `<td class="pa-print-difference${color}">${delta==null?'—':(delta>0?'+':'')+nf(delta,2)}</td>`;
   }
   if(key==='completed'){
    return `<td class="pa-print-completed">${recorded==null?'—':printedQuantity(recorded,e.unit)}</td>`;
   }
   const progress=ctx.progress?ctx.progress(task):task.manualPercent??task.percent;
   return `<td class="pa-print-readiness">${progress==null||!Number.isFinite(Number(progress))?'—':nf(progress)+'%'}</td>`;
  }).join('');
  const tempo=e.known&&e.tempo!==null?(e.horizontal?'Заливка '+nf(e.amount):nf(e.tempo,2)+' '+e.unit+'/день'):'—';
  const daily=days.map((d,i)=>{
   const value=e.daily[d]??0,fact=task.facts?.[d],sunday=new Date(time(d)).getUTCDay()===0;
   const cell=canEdit?`<input type="number" min="0" step="${e.integer?'1':'any'}" data-pa-fact-task="${esc(task.id)}"
    data-pa-fact-day="${d}" value="${esc(fact??'')}" placeholder="—" aria-label="Факт ${esc(task.name)} ${fmt(d)}" title="Факт, ${e.unit}">`:
    `<small class="pa-fact" title="Факт по записи дня">${fact===undefined?'—':nf(fact,2)}</small>`;
   return `<td class="${sunday?'pa-sunday':''}${print?monthStart(days,i):''}"><span class="pa-plan" title="План">${e.known?value?nf(value,2):'·':'—'}</span>${cell}</td>`;
  }).join('');
  return `<tr class="${e.known?'':'pa-missing'}"><th>${workTitle}${place?`<small>${esc(place)}</small>`:''}${screenDates}${warnings}</th>
   ${dateCells}${values}
   <td class="pa-print-tempo">${tempo}</td>${daily}</tr>`;
 };
 const rows=groups?groups.map(group=>`<tr class="pa-print-group"><th scope="rowgroup" colspan="${4+columns.length+days.length}">${esc(group.label)}</th></tr>
  ${group.entries.map(rowHtml).join('')}`).join(''):entries.map(rowHtml).join('');
 const note=print?'':'<p class="pa-note">В ячейке сверху — план, снизу — факт по дневной записи. Анкеры и сваи распределяются целыми штуками. Устройство и натяжение анкеров считаются отдельно. В режиме «Остаток» учитывается готовность на выбранную дату.</p>';
 const scrollAttrs=print?'class="pa-scroll"':`class="pa-scroll pa-daily-scroll${days.length===1?' pa-single-day':''}"
  data-pa-scroll-key="${esc(data.kind+':'+days[0]+':'+days.length)}" tabindex="0" role="region"
  aria-label="План и факт по дням — ${esc(data.label)}" style="--pa-day-count:${days.length}"`;
 return `<div ${scrollAttrs}><table class="pa-table pa-daily">${print?printWidths(columns,days.length,!!groups):''}
  <thead><tr><th${rowspan}>Работа / захватка</th>${dates}${amountHeaders}
  <th class="pa-print-tempo"${rowspan}>Нужно в рабочий день</th>
  ${print?monthHeadings(days)+'</tr><tr>': ''}${headings}</tr></thead><tbody>${rows}</tbody></table></div>${note}`;
}
function missingHtml(model){const missing=model.entries.filter(e=>!e.known);return missing.length?'<details class="pa-missing-list"><summary>Не заполнен объём: '+missing.length+' работ — исключены из сумм</summary>'+missing.map(e=>'<button type="button" data-pa-work="'+esc(e.t.id)+'">'+esc(e.t.name)+' · '+esc(e.t.zone||'Без захватки')+'</button>').join('')+'</details>':'';}
function dailyScrollPositions(host){
 return new Map([...host.querySelectorAll('.pa-daily-scroll')].map(view=>[
  view.dataset.paScrollKey,{left:view.scrollLeft,top:view.scrollTop}
 ]));
}
function render(host,ctx){if(!state.day)state.day=ctx.asOf;
 const previousScroll=dailyScrollPositions(host),workspaceTop=host.scrollTop;
 const kinds=state.panel==='daily'?new Set(dailyData(ctx.tasks,ctx,true).entries.map(e=>e.kind)):new Set;
 const available=Object.entries(names).filter(([kind])=>kinds.has(kind));
 if(state.panel==='daily'&&state.span!==1&&available.length){
  const before=selectedKinds(),compatible=before.filter(kind=>kinds.has(kind));
  if(before.length&&!compatible.length)state.kinds=available.map(([kind])=>kind);
  else if(state.kinds)state.kinds=compatible;
 }
 const single=state.span===1,filterForDay=single&&state.singleDayFilter!==false;
 const model=analyze(ctx.tasks,{...state,remaining:false,asOf:ctx.asOf,progress:ctx.progress});
 const dailyToolbar=`<div class="pa-toolbar"><details class="pa-kind-picker">
  <summary>Виды работ: ${selectedKinds().filter(kind=>kinds.has(kind)).length} из ${available.length}</summary>
  <div>${available.map(([kind,name])=>`<label><input type="checkbox" data-pa-kind="${kind}" ${selectedKinds().includes(kind)?'checked':''}>${name}</label>`).join('')}
  <button type="button" data-pa-all>Выбрать все</button><button type="button" data-pa-clear>Снять выбор</button></div></details>
  <button type="button" id="paPrev" aria-label="Предыдущий интервал">←</button>
  <input type="date" id="paDay" aria-label="${single?'Дата факта':'Начало подневной раскладки'}" value="${single?(state.singleDay||today()):state.day}">
  <button type="button" id="paNext" aria-label="Следующий интервал">→</button>
  <select id="paSpan" aria-label="Дней в раскладке">${dailySpans.map(days=>`<option value="${days}" ${state.span===days?'selected':''}>${days===1?'1 день':days+' дней'}</option>`).join('')}</select>
  <button type="button" id="paToday">Сегодня</button>
  ${single?`<label><input type="checkbox" id="paDayFilter" ${filterForDay?'checked':''}> Работы на эту дату</label>`:''}
  <label><input type="checkbox" id="paRemaining" ${state.remaining?'checked':''}> Остаток с ${fmt(ctx.asOf)} до окончания</label>
 </div><div id="paDailyTables"></div>`;
 const summary=`<div class="pa-toolbar">
  <label>БП + ФП <input id="paFoundationRate" aria-label="Выработка бетонной подготовки и ФП" type="number" min="0.01" step="0.1" value="${state.foundationRate}"> м³/чел.-день</label>
  <label>Выше ФП <input id="paAboveRate" aria-label="Выработка выше ФП" type="number" min="0.01" step="0.1" value="${state.aboveRate}"> м³/чел.-день</label>
 </div>`;
 host.classList.add('parking-analytics');
 host.innerHTML=`<section class="pa-panel"><div class="pa-toolbar"><div class="seg">
  <button type="button" data-pa-panel="summary" class="${state.panel==='summary'?'on':''}">Сроки и месяцы</button>
  <button type="button" data-pa-panel="daily" class="${state.panel==='daily'?'on':''}">План / факт по дням</button>
 </div><button type="button" id="paPrint">Печать / PDF</button></div>${coverageHtml(model)}
 <p class="pa-note">Текущие сроки графика. Отбор по группе, названию и подрядчику сохраняется; период показа и скрытие завершённых не обрезают расчёт. Для бетона единица м³ определяется по виду монолитной работы.</p>
 ${state.panel==='summary'?summary+intervalHtml(model)+monthlyHtml(model)+monthlyHtml(model,true):dailyToolbar}
 ${missingHtml(model)}</section>`;
 const redraw=()=>render(host,ctx);
 const panel=host.querySelector('#paDailyTables');
 const picker=host.querySelector('.pa-kind-picker');
 const drawDaily=(positions=dailyScrollPositions(panel))=>{
  const data=dailyData(ctx.tasks,ctx),groups=dailyGroups(data);
  panel.innerHTML=groups.length?groups.map(group=>dailyHeading(group)+dailyHtml(group,ctx)).join(''):dailyHtml(data,ctx);
  for(const view of panel.querySelectorAll('.pa-daily-scroll')){
   const position=positions.get(view.dataset.paScrollKey);
   if(position){view.scrollLeft=position.left;view.scrollTop=position.top;}
  }
  panel.querySelectorAll('[data-pa-work]').forEach(b=>b.onclick=()=>ctx.openTask?.(b.dataset.paWork));
  for(const input of panel.querySelectorAll('[data-pa-fact-task]')){
   input.onkeydown=e=>{if(e.key==='Enter')input.blur();};
   input.onchange=async()=>{
    input.disabled=true;
    try{
     if(input.value!==''&&(!Number.isFinite(+input.value)||+input.value<0||input.step==='1'&&!Number.isInteger(+input.value)))throw Error('Введите неотрицательный объём; анкеры и сваи — целое число.');
     await ctx.saveFact(input.dataset.paFactTask,input.dataset.paFactDay,input.value);
    }catch(e){ctx.error?.(e);}
    finally{input.disabled=false;}
   };
  }
 };
 if(picker){
  const boxes=[...picker.querySelectorAll('[data-pa-kind]')];
  const change=()=>{
   state.kinds=boxes.filter(b=>b.checked).map(b=>b.dataset.paKind);
   picker.querySelector('summary').textContent='Виды работ: '+state.kinds.length+' из '+boxes.length;
   drawDaily();
  };
  picker.onchange=change;
  picker.querySelector('[data-pa-all]').onclick=()=>{boxes.forEach(b=>b.checked=true);change();};
  picker.querySelector('[data-pa-clear]').onclick=()=>{boxes.forEach(b=>b.checked=false);change();};
  drawDaily(previousScroll);
  if(previousScroll.size)host.scrollTop=workspaceTop;
 }
 host.querySelectorAll('[data-pa-panel]').forEach(button=>button.onclick=()=>{state.panel=button.dataset.paPanel;redraw();});
 host.querySelectorAll('[data-pa-work]').forEach(button=>button.onclick=()=>ctx.openTask?.(button.dataset.paWork));
 host.querySelector('#paPrint').onclick=()=>openPrint(ctx);
 for(const [id,key] of [['paFoundationRate','foundationRate'],['paAboveRate','aboveRate']]){
  const el=host.querySelector('#'+id);
  if(el)el.onchange=()=>{
   if(!Number.isFinite(+el.value)||+el.value<=0){el.value=state[key];return;}
   state[key]=+el.value;
   redraw();
  };
 }
 if(!picker)return;
 const setDay=day=>{
  if(!Number.isFinite(time(day)))return;
  state[single?'singleDay':'day']=day;
  redraw();
 };
 const changeSpan=(next,day)=>{
  if(!single&&next===1)periodScroll.set(host,{span:state.span,positions:dailyScrollPositions(host),top:host.scrollTop});
  if(day)state.singleDay=day;
  state.span=next;
  redraw();
  const saved=periodScroll.get(host);
  if(single&&next===saved?.span){
   for(const view of host.querySelectorAll('.pa-daily-scroll')){
    const position=saved.positions.get(view.dataset.paScrollKey);
    if(position){view.scrollLeft=position.left;view.scrollTop=position.top;}
   }
   host.scrollTop=saved.top;
  }
 };
 host.querySelector('#paDay').onchange=e=>setDay(e.target.value);
 host.querySelector('#paSpan').onchange=e=>changeSpan(+e.target.value);
 host.querySelector('#paToday').onclick=()=>changeSpan(1,today());
 if(single)host.querySelector('#paDayFilter').onchange=e=>{state.singleDayFilter=e.target.checked;redraw();};
 host.querySelector('#paRemaining').onchange=e=>{state.remaining=e.target.checked;redraw();};
 const start=single?(state.singleDay||today()):state.day;
 for(const [id,sign] of [['paPrev',-1],['paNext',1]]){
  host.querySelector('#'+id).onclick=()=>setDay(stamp(time(start)+sign*state.span*DAY));
 }
}
let dailyPrintSettings={paper:'A3',orientation:'landscape',mode:'paged',scale:100,days:14,dateFont:7,columns:defaultQuantityColumns};

function sheetLayout(settings){
 const paper=settings.paper==='A4'?'A4':'A3';
 const orientation=settings.orientation==='portrait'?'portrait':'landscape';
 const landscape=orientation==='landscape';
 const days=landscape?(paper==='A3'?[7,10,14]:[7,10]):[5,7];
 return {
  paper,orientation,days,
  width:landscape?(paper==='A3'?400:277):(paper==='A3'?277:190),
  height:landscape?(paper==='A3'?277:190):(paper==='A3'?400:277),
  rows:landscape&&paper==='A4'?6:8
 };
}

function sheetScale(value){return Math.max(40,Math.min(150,Number(value)||100));}
function fitSheets(rootEl,layout,requested){
 const sheets=[...rootEl.querySelectorAll('.parking-report')];
 let low=0,high=requested/100;
 for(let pass=0;pass<9;pass++){
  const zoom=pass===0?high:(low+high)/2;
  for(const sheet of sheets)sheet.style.setProperty('--pa-print-scale',zoom);
  const fits=sheets.every(sheet=>sheet.getBoundingClientRect().height<=sheet.offsetWidth/layout.width*(layout.height-1));
  if(fits){low=zoom;if(pass===0)break;}
  else high=zoom;
 }
 const scale=Math.floor(low*100+1e-8);
 for(const sheet of sheets)sheet.style.setProperty('--pa-print-scale',scale/100);
 return scale;
}

function openPrint(ctx,titleDraft){
 if(state.panel!=='daily'){print(ctx,dailyPrintSettings,titleDraft);return;}
 const doc=root.document;
 if(doc.querySelector('.parking-print-settings'))return;
 const dialog=doc.createElement('dialog');
 dialog.className='cut-edit-dialog parking-print-settings';
 dialog.innerHTML=`<form>
  <h2>Параметры листа</h2>
  <label>Формат <select name="paper"><option>A3</option><option>A4</option></select></label>
  <label>Ориентация <select name="orientation"><option value="landscape">Альбомная</option><option value="portrait">Книжная</option></select></label>
  <label>Компоновка <select name="mode"><option value="paged">Разбить на листы</option><option value="single">Весь период на одном листе</option></select></label>
  <label>Дней на листе <select name="days"></select></label>
  <label>Масштаб <input name="scale" type="range" min="40" max="150" step="5"><output data-scale></output></label>
  <fieldset><legend>Столбцы печатной таблицы</legend>
   ${Object.entries(quantityColumns).map(([key,label])=>`<label><input type="checkbox" name="${key}" ${dailyPrintSettings.columns[key]?'checked':''}> ${label}</label>`).join('')}
  </fieldset>
  <div class="parking-print-buttons"><button type="button" class="btn" data-cancel>Отмена</button>
   <button type="submit" class="btn dark">Предпросмотр печати</button></div>
 </form>`;
 doc.body.append(dialog);
 const form=dialog.querySelector('form'),paper=form.querySelector('[name="paper"]'),
  orientation=form.querySelector('[name="orientation"]'),days=form.querySelector('[name="days"]'),
  mode=form.querySelector('[name="mode"]'),scale=form.querySelector('[name="scale"]');
 mode.value=dailyPrintSettings.mode;
 scale.value=sheetScale(dailyPrintSettings.scale);
 scale.oninput=()=>{form.querySelector('[data-scale]').textContent=scale.value+'%';};
 scale.oninput();
 mode.onchange=()=>{days.disabled=mode.value==='single';days.closest('label').hidden=days.disabled;};
 mode.onchange();
 paper.value=dailyPrintSettings.paper;
 orientation.value=dailyPrintSettings.orientation;
 const syncDays=(preferred)=>{
  const choices=sheetLayout({paper:paper.value,orientation:orientation.value}).days;
  days.innerHTML=choices.map(n=>`<option value="${n}">${n}</option>`).join('');
  days.value=choices.includes(preferred)?preferred:choices.at(-1);
 };
 syncDays(dailyPrintSettings.days);
 paper.onchange=orientation.onchange=()=>syncDays(Number(days.value));
 const close=()=>{dialog.close();dialog.remove();};
 dialog.querySelector('[data-cancel]').onclick=close;
 dialog.addEventListener('cancel',()=>dialog.remove());
 form.onsubmit=e=>{
  e.preventDefault();
  const dateFont=dailyPrintSettings.dateFont;
  const columns=Object.fromEntries(Object.keys(quantityColumns).map(key=>[key,form.querySelector('[name="'+key+'"]').checked]));
  dailyPrintSettings={paper:paper.value,orientation:orientation.value,mode:mode.value,scale:sheetScale(scale.value),days:Number(days.value),dateFont,columns};
  close();
  print(ctx,dailyPrintSettings,titleDraft);
 };
 dialog.showModal();
}

function print(ctx,settings=dailyPrintSettings,titleDraft={}){
 const doc=root.document,summary=state.panel==='summary',layout=sheetLayout(summary?{}:settings),chunks=[];
 const daysPerSheet=layout.days.includes(settings.days)?settings.days:layout.days.at(-1);
 const single=!summary&&settings.mode==='single';
 if(summary){
  const model=analyze(ctx.tasks,{...state,remaining:false,asOf:ctx.asOf,progress:ctx.progress});
  chunks.push(intervalHtml(model)+monthlyHtml(model)+monthlyHtml(model,true));
 }else if(single){
  const daily=dailyData(ctx.tasks,ctx),groups=dailyGroups(daily);
  if(groups.length)chunks.push(`<h2 class="pa-kind-heading">Период <small>${fmt(daily.start)} — ${fmt(daily.end)}</small></h2>`+
   dailyHtml({...daily,groups},ctx,settings.columns||defaultQuantityColumns));
 }else for(const group of dailyGroups(dailyData(ctx.tasks,ctx))){
  for(let d=0;d<group.days.length;d+=daysPerSheet){
   const days=group.days.slice(d,d+daysPerSheet);
   for(let i=0;i<group.entries.length;i+=layout.rows){
    const entries=group.entries.slice(i,i+layout.rows);
    chunks.push(dailyHeading(group,days,true)+dailyHtml({...group,days,entries},ctx,settings.columns||defaultQuantityColumns));
   }
  }
 }
 if(!chunks.length)chunks.push('<p>Нет работ в выбранном интервале.</p>');
 const rootEl=doc.getElementById('printRoot');
 const title=summary?'Объёмы и ресурсы':'План / факт по дням';
 const initialTitle='Многоуровневый паркинг · '+title;
 const orientationLabel=layout.orientation==='landscape'?'альбомная':'книжная';
 rootEl.innerHTML=`<div class="report-actions"><b>Паркинг · ${title} · ${layout.paper} · ${orientationLabel} · Листов: ${chunks.length}</b>
  ${summary?'':`<label class="report-width-control">Масштаб <input id="paPreviewScale" type="range" min="40" max="150" step="5" value="${sheetScale(settings.scale)}"><output id="paPreviewScaleValue"></output></label>
   <label class="report-width-control">Шрифт дат календаря <input id="paPreviewDateFont" type="range" min="5" max="9" step="0.5" value="${Math.max(5,Math.min(9,Number(settings.dateFont)||7))}"><output id="paPreviewDateFontValue"></output></label>
   <label class="report-width-control"><input type="checkbox" id="paPreviewComment" ${settings.columns?.comment?'checked':''}> Комментарий</label>
   <button type="button" class="btn" id="paSheetSettings">Параметры листа</button>`}
  <button type="button" class="btn dark" id="paPrintNow">Печать / Сохранить PDF</button>
  <button type="button" class="btn" id="paPrintClose">Закрыть</button></div>`+chunks.map((body,i)=>`<section class="report-page parking-report${single?' pa-single-sheet':''}${summary?'':' pa-daily-sheet'}"
   data-paper="${layout.paper}" style="width:${layout.width}mm">
   <header><h1>${esc(titleDraft.title||initialTitle)}</h1><div data-report-period>Состояние на ${fmt(ctx.asOf)}</div></header>
   ${body}${root.GPR_REPORT.pageFooter(`Воскресенье — выходной. Расчёт по текущим срокам и заполненным объёмам.`,i+1,chunks.length)}
  </section>`).join('');
 let style=doc.getElementById('printPageStyle');
 if(!style){style=doc.createElement('style');style.id='printPageStyle';doc.head.append(style);}
 style.textContent=`@page{size:${layout.paper} ${layout.orientation};margin:10mm}
  @media print{body.report-preview>#printRoot:has(>.parking-report),body>#printRoot>.parking-report{width:${layout.width}mm!important}}`;
 rootEl.dataset.paper=layout.paper;
 rootEl.dataset.orientation=layout.orientation;
 rootEl.dataset.links=rootEl.dataset.fit=rootEl.dataset.fillHeight='0';
 rootEl.style.setProperty('--print-title-size',(titleDraft.size||14)+'pt');
 doc.body.classList.add('report-preview');
 rootEl.scrollTop=0;
 let fitTitle=()=>{};
 if(!summary){
  const slider=doc.getElementById('paPreviewScale'),output=doc.getElementById('paPreviewScaleValue');
  const applyScale=()=>{
   if(!rootEl.getBoundingClientRect)return;
   const requested=sheetScale(slider.value),applied=fitSheets(rootEl,layout,requested);
   dailyPrintSettings.scale=requested;
   output.textContent=applied===requested?requested+'%':applied+'% · по размеру листа';
  };
  slider.oninput=applyScale;
  const dateFont=doc.getElementById('paPreviewDateFont');
  dateFont.oninput=()=>{
   const size=Math.max(5,Math.min(9,Number(dateFont.value)||7));
   dailyPrintSettings.dateFont=size;
   for(const sheet of rootEl.querySelectorAll('.pa-daily-sheet'))sheet.style.setProperty('--pa-calendar-font',size+'pt');
   doc.getElementById('paPreviewDateFontValue').textContent=size.toLocaleString('ru-RU')+' pt';
   applyScale();
  };
  dateFont.oninput();
  fitTitle=applyScale;
  const comment=doc.getElementById('paPreviewComment');
  comment.onchange=()=>{
   const scroll=rootEl.scrollTop;
   dailyPrintSettings.columns={...dailyPrintSettings.columns,comment:comment.checked};
   print(ctx,{...settings,scale:Number(slider.value),dateFont:Number(dateFont.value),columns:{...settings.columns,comment:comment.checked}},titleDraft);
   rootEl.scrollTop=scroll;
   doc.getElementById('paPreviewComment').focus({preventScroll:true});
  };
  doc.getElementById('paSheetSettings').onclick=()=>openPrint(ctx,titleDraft);
 }
 root.GPR_PRINT_TITLE?.mount(rootEl.querySelector('.report-actions'),{
  title:titleDraft.title||initialTitle,size:titleDraft.size||14,defaultTitle:initialTitle,defaultSize:14,onChange:(title,size)=>{
   Object.assign(titleDraft,{title,size});
   rootEl.style.setProperty('--print-title-size',size+'pt');
   for(const heading of rootEl.querySelectorAll('.parking-report > header h1'))heading.textContent=title;
   fitTitle();
  }
 });
 const printButton=doc.getElementById('paPrintNow');
 root.GPR_REPORT.mountPrintLogo(rootEl,printButton,checked=>{titleDraft.showLogo=checked;},titleDraft.showLogo);
 fitTitle();
 printButton.onclick=()=>root.GPR_REPORT.printWithLogo(doc);
 doc.getElementById('paPrintClose').onclick=()=>root.GPR_REPORT.close(doc);
}
function shareState(){
 const {panel,day,span,remaining,kinds,singleDay,singleDayFilter,foundationRate,aboveRate}=state;
 return {panel,day,span,remaining,kinds,singleDay,singleDayFilter,foundationRate,aboveRate};
}
function restoreShareState(saved){
 if(!saved||typeof saved!=='object')return;
 if(['summary','daily'].includes(saved.panel))state.panel=saved.panel;
 if(dailySpans.includes(saved.span))state.span=saved.span;
 for(const key of ['day','singleDay'])if(typeof saved[key]==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(saved[key])&&Number.isFinite(time(saved[key])))state[key]=saved[key];
 for(const key of ['remaining','singleDayFilter'])if(typeof saved[key]==='boolean')state[key]=saved[key];
 for(const key of ['foundationRate','aboveRate'])if(Number.isFinite(saved[key])&&saved[key]>0)state[key]=saved[key];
 if(Array.isArray(saved.kinds))state.kinds=saved.kinds.filter(key=>typeof key==='string'&&Object.hasOwn(names,key));
}
root.GPR_PARKING_VOLUMES={state,shareState,restoreShareState,classify,volume,workingDays,distributed,completed,allocation,monthsBetween,interval,analyze,dailyData,dailyGroups,render,openPrint,print};if(typeof module!=='undefined')module.exports=root.GPR_PARKING_VOLUMES;
})(typeof window!=='undefined'?window:globalThis);
