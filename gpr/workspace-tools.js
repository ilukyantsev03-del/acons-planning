'use strict';
(function(root){
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state={names:new Set,contractors:new Set},DAY=86400000;
const dimensions=new Map;
const filterOrder=new Set;
function filterChanged(key){filterOrder.delete(key);filterOrder.add(key);}
function clearFilters(){for(const values of Object.values(state))values.clear();filterOrder.clear();}
let redraw=()=>{};
function mount(host,render){redraw=render;if(document.getElementById('workspaceTools'))return;const box=document.createElement('div');box.id='workspaceTools';box.className='workspace-tools';box.innerHTML=`<details class="multi-filter" data-key="names"><summary>Работы: все</summary><input type="search" autocomplete="off" placeholder="Название или номера через ;" aria-label="Найти в списке работ по названию или номерам"><button type="button" data-clear>Сбросить</button><div class="multi-options"></div></details><details class="multi-filter" data-key="contractors"><summary>Подрядчики: все</summary><input type="search" autocomplete="off" placeholder="Найти подрядчика" aria-label="Найти в списке подрядчиков"><button type="button" data-clear>Сбросить</button><div class="multi-options"></div></details><label><input type="checkbox" id="calendarFacts"> Факт по дням · календарь</label><label><input type="checkbox" id="contractorColumn"> Подрядчик</label><label><input type="checkbox" id="quantityColumns"> Выполнено / объём</label>`;host.append(box);box.querySelectorAll('.multi-filter').forEach(d=>{d.querySelector('input').oninput=e=>{for(const l of d.querySelectorAll('.multi-options label'))l.hidden=!l.textContent.toLowerCase().includes(e.target.value.toLowerCase());};d.querySelector('[data-clear]').onclick=()=>{state[d.dataset.key].clear();d.querySelectorAll('input[type=checkbox]').forEach(i=>i.checked=false);caption(d);redraw();};});box.querySelector('#calendarFacts').onchange=e=>{const gantt=host.querySelector('[data-view=gantt]');if(e.target.checked&&gantt&&!gantt.classList.contains('on'))gantt.click();else redraw();};box.querySelector('#contractorColumn').onchange=()=>redraw();box.querySelector('#quantityColumns').onchange=()=>{document.body.classList.toggle('quantity-columns',quantity());redraw();};compactControls(host);}
function caption(d){const n=state[d.dataset.key].size;d.querySelector('summary').textContent=(dimensions.get(d.dataset.key)?.label||(d.dataset.key==='names'?'Работы':'Подрядчики'))+': '+(n?'выбрано '+n:'все');}
const optionSignatures=new Map;
function options(tasks,{showNames=true,showContractors=true,candidates={}}={}){
 const available=tasks.filter(t=>!t.summary&&!t.hidden);
 const categories=[['names',showNames,(candidates.names||available).map(t=>t.name)],['contractors',showContractors,(candidates.contractors||available).map(t=>t.contractor||'')]];
 for(const [key,show,values] of categories){
  const valid=new Set(show?values:[]);
  for(const value of state[key])if(!valid.has(value))state[key].delete(value);
  const filter=document.querySelector('[data-key="'+key+'"]');
  if(!filter)continue;
  filter.hidden=!show;
  const sorted=[...valid].sort((a,b)=>a.localeCompare(b,'ru'));
  const signature=JSON.stringify(sorted);
  if(optionSignatures.get(key)!==signature){
   optionSignatures.set(key,signature);
   const optionsList=filter.querySelector('.multi-options');
   optionsList.innerHTML=sorted.map(value=>`<label><input type="checkbox" value="${esc(value)}" ${state[key].has(value)?'checked':''}>${esc(value||'Без подрядчика')}</label>`).join('')||'<span>Нет вариантов</span>';
   optionsList.onchange=e=>{
    const {value,checked}=e.target;
    if(checked)state[key].add(value);
    else state[key].delete(value);
    filterChanged(key);
    caption(filter);
    redraw();
   };
   const search=filter.querySelector('input[type="search"]');
   search.oninput({target:search});
  }
  if(key==='names'){
   const search=filter.querySelector('input[type="search"]');
   search.oninput=()=>{
    const query=search.value, picker=root.GPR_TASK_PICKER;
    const match=picker?.workNumbers(query)?picker.workSearch(query,()=>picker.catalog(tasks).numbers,t=>[t.name]):null;
    const names=match?new Set((candidates.names||available).filter(match).map(t=>t.name)):null;
    for(const label of filter.querySelectorAll('.multi-options label'))
     label.hidden=names?!names.has(label.querySelector('input').value):!label.textContent.toLowerCase().includes(query.toLowerCase());
   };
   search.oninput();
  }
  filter.querySelectorAll('.multi-options input').forEach(input=>{input.checked=state[key].has(input.value);});
  caption(filter);
 }
}
function dimensionFilters(specs){
 for(const spec of specs){
  dimensions.set(spec.key,spec);state[spec.key]??=new Set;
  const allowed=new Set(spec.items.map(x=>String(x.value)));for(const v of state[spec.key])if(!allowed.has(v))state[spec.key].delete(v);
  let d=document.querySelector(`[data-key="${spec.key}"]`);
  if(!d){d=document.createElement('details');d.className='multi-filter';d.dataset.key=spec.key;d.innerHTML=`<summary></summary><input placeholder="Поиск в списке" aria-label="Найти: ${esc(spec.label)}"><button type="button" data-clear>Сбросить</button><div class="multi-options"></div>`;
   const host=spec.host||document.getElementById('mainFilterRow'),anchor=document.getElementById('search');host.insertBefore(d,anchor?.parentElement===host?anchor:null);
   d.querySelector('input').oninput=e=>{for(const l of d.querySelectorAll('.multi-options label'))l.hidden=!l.textContent.toLowerCase().includes(e.target.value.toLowerCase());};
   d.querySelector('[data-clear]').onclick=()=>{state[spec.key].clear();d.querySelectorAll('input[type=checkbox]').forEach(i=>i.checked=false);caption(d);(dimensions.get(spec.key).onChange||redraw)();};
   d.querySelector('.multi-options').onchange=e=>{if(e.target.type!=='checkbox')return;e.target.checked?state[spec.key].add(e.target.value):state[spec.key].delete(e.target.value);filterChanged(spec.key);caption(d);(dimensions.get(spec.key).onChange||redraw)();};
  }
  const signature=JSON.stringify(spec.items);if(d.dataset.signature!==signature){d.querySelector('.multi-options').innerHTML=spec.items.map(item=>`<label><input type="checkbox" value="${esc(item.value)}" ${state[spec.key].has(String(item.value))?'checked':''}>${esc(item.label)}</label>`).join('')||'<span>Нет вариантов</span>';d.dataset.signature=signature;}
  const q=d.querySelector('input').value.toLowerCase();for(const l of d.querySelectorAll('.multi-options label')){l.hidden=!l.textContent.toLowerCase().includes(q);const input=l.querySelector('input');input.checked=state[spec.key].has(input.value);}caption(d);
 }
}
function refreshFilters(tasks,{specs=[],selects=[],showNames=true,showContractors=true,visible=()=>true}={}){
 const base=tasks.filter(t=>!t.summary&&!t.hidden);
 const standard=[
  ...(showNames?[{key:'names',valueOf:t=>t.name}]:[]),
  ...(showContractors?[{key:'contractors',valueOf:t=>t.contractor||''}]:[])
 ];
 const filters=[...specs,...selects,...standard].map(spec=>({
  ...spec,
  values:new Map(base.map(t=>[t,[spec.valueOf(t)].flat().map(v=>String(v??''))])),
  chosen:new Set(spec.select?(spec.selected?[spec.selected]:[]):selection(spec.key))
 }));
 const matches=(t,f)=>!f.chosen.size||f.values.get(t).some(v=>f.chosen.has(v));
 const priority=[...filterOrder].reverse();
 const rank=key=>priority.includes(key)?priority.indexOf(key):priority.length;
 const ordered=[...filters].sort((a,b)=>rank(a.key)-rank(b.key));
 let compatible=base;
 for(const f of ordered){
  if(!f.chosen.size)continue;
  const allowed=new Set(compatible.flatMap(t=>f.values.get(t)));
  f.chosen=new Set([...f.chosen].filter(v=>allowed.has(v)));
  compatible=compatible.filter(t=>matches(t,f));
 }
 const shown=base.filter(visible),candidates={};
 const filteredSpecs=[];
 for(const f of filters){
  const pool=shown.filter(t=>filters.every(other=>other===f||f.level!=null&&other.level>f.level||matches(t,other)));
  const available=new Set(pool.flatMap(t=>f.values.get(t)));
  // A date or text query can hide valid selected values temporarily. Keep them available for clearing.
  for(const v of f.chosen)available.add(v);
  if(f.select){
   const value=[...f.chosen][0]||'';
   f.setValue?.(value);
   const items=f.items.filter(item=>available.has(String(item.value)));
   const signature=JSON.stringify([f.allLabel,items,value]);
   if(f.select.dataset.filterSignature!==signature){
    f.select.innerHTML=`<option value=""${value?'':' selected'}>${esc(f.allLabel)}</option>`+items.map(item=>`<option value="${esc(item.value)}"${String(item.value)===value?' selected':''}>${esc(item.label)}</option>`).join('');
    f.select.dataset.filterSignature=signature;
   }
   if(f.select.value!==value)f.select.value=value;
  }else{
   state[f.key]=f.chosen;
   if(f.items)filteredSpecs.push({...specs.find(spec=>spec.key===f.key),items:f.items.filter(item=>available.has(String(item.value)))});
   else candidates[f.key]=base.filter(t=>f.values.get(t).some(v=>available.has(v)));
  }
 }
 for(const key of dimensions.keys())if(!specs.some(spec=>spec.key===key)){
  dimensions.delete(key);state[key]?.clear();document.querySelector(`[data-key="${key}"]`)?.remove();
 }
 dimensionFilters(filteredSpecs);
 options(base,{showNames,showContractors,candidates});
}
function filterSnapshot(){
 return {values:Object.fromEntries(Object.entries(state).filter(([,values])=>values.size).map(([key,values])=>[key,[...values]])),order:[...filterOrder]};
}
function restoreFilters(saved){
 if(!saved||!saved.values||typeof saved.values!=='object')return;
 clearFilters();
 const valid=key=>/^(names|contractors|buildings|liftGroups|fin-[a-z]+|combined-[a-z]+)$/.test(key);
 for(const [key,values] of Object.entries(saved.values)){
  if(valid(key)&&Array.isArray(values))state[key]=new Set(values.filter(value=>typeof value==='string'&&value.length<=500).slice(0,400));
 }
 if(Array.isArray(saved.order))for(const key of saved.order)if(typeof key==='string'&&(valid(key)||/^(fStage|fCat|fType|fCon|groupFilter)$/.test(key)))filterChanged(key);
}
function selection(key){return [...(state[key]||[])];}
function accepts(t){return(!state.names.size||state.names.has(t.name))&&(!state.contractors.size||state.contractors.has(t.contractor||''))&&[...dimensions.values()].every(spec=>!state[spec.key].size||state[spec.key].has(String(spec.valueOf(t)??'')));}
function quantity(){return!!document.getElementById('quantityColumns')?.checked;}
function active(){return Object.values(state).some(values=>values.size>0);}
function facts(){return!!document.getElementById('calendarFacts')?.checked;}
function asOf(){return document.getElementById('reportDate')?.value||document.getElementById('statusDate')?.value||new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Moscow'});}
function done(t,day=asOf()){return (+t.open||0)+Object.entries(t.facts||{}).filter(([d])=>d<=day).reduce((s,[,n])=>s+(+n||0),0);}
function putFact(t,day,raw,cutoff=asOf(),previousPercent=0){const before=t.factProgressOpening;if(t.progressMode==='percent'&&day>cutoff&&raw!=='')t.factProgressOpening={from:day,percent:previousPercent,mode:'percent'};t.facts={...t.facts};if(raw==='')delete t.facts[day];else t.facts[day]=+raw;if(t.factProgressOpening&&raw!==''&&day<t.factProgressOpening.from)t.factProgressOpening.from=day;t.progressMode='volume';if(t.factProgressOpening&&!Object.keys(t.facts).length){t.progressMode=t.factProgressOpening.mode;t.percent=t.factProgressOpening.percent;t.manualPercent=t.factProgressOpening.percent;delete t.factProgressOpening;}}
function showContractor(){return !!document.getElementById('contractorColumn')?.checked;}
function contractorValue(task,editable){
 if(task.summary)return '';
 const value=esc(task.contractor||'');
 return editable
  ? `<input type="text" class="contractor-inline" data-contractor="${esc(task.id)}" data-save-on-change value="${value}" aria-label="Подрядчик: ${esc(task.name)}" title="${value}" placeholder="Не назначен">`
  : `<span title="${value}">${value||'—'}</span>`;
}
function quantityCell(t){return quantity()?`<td class="quantity">${t.summary?'':`${done(t).toLocaleString('ru-RU')} / ${t.vol??'—'} ${esc(t.unit||'')}`}</td>`:'';}
function title(fallback){const parts=[];for(const spec of dimensions.values()){const selected=spec.items.filter(item=>state[spec.key].has(String(item.value)));if(selected.length)parts.push(selected.map(item=>item.title||item.label).join(', '));}for(const id of ['fin-building','fin-block','fin-floor','fin-type','groupFilter','fStage','fType']){const el=document.getElementById(id);if(el?.value){const text=el.selectedOptions[0].textContent;parts.push(id==='fin-block'&&/^\d+$/.test(text)?'Блок '+text:id==='fin-floor'?text==='-1'?'Подвал':'Этаж '+text:text);}}if(state.names.size){const names=[...state.names].join(', ');parts.push(state.names.size>3||state.names.size>1&&names.length>80?'Видов работ: '+state.names.size:names);}if(state.contractors.size)parts.push([...state.contractors].map(x=>x||'Без подрядчика').join(', '));return ([...new Set(parts)].join(' · ')||fallback).replace(/(^| · )ГК(?= · |$)/g,'$1Главный корпус');}
let metricHistory={},metricSequence=0,metricKey='',metricPaint=()=>{};
function renderMetrics(rows,o={}){
 const R=root.GPR_REPORT;if(!R)return;let box=document.getElementById('selectionMetrics');if(!box){box=document.createElement('details');box.id='selectionMetrics';box.className='selection-metrics';box.innerHTML='<summary aria-label="Показатели выбранных работ"></summary><div class="metric-period"><label>Сравнить с <input type="date" aria-label="Дата сравнения готовности"></label><span>Вес — длительность базовой работы; пустые проценты = 0. Вехи и сводные строки исключены.</span></div>';(o.host||document.querySelector('.view-filter-content')||document.querySelector('.mock-top,.top')).append(box);box.querySelector('input').onchange=()=>{metricKey='';redraw();};}
 const current=o.asOf||asOf(),floor=o.historyStart||'2026-11-17',input=box.querySelector('input'),prior=new Date(Math.max(Date.parse(floor),Date.parse(current)-7*DAY)).toISOString().slice(0,10);input.min=floor;input.max=current;input.disabled=!!o.previous;if(o.previousDay)input.value=o.previousDay;if(!o.previousDay&&(!input.value||input.value<floor||input.value>current))input.value=prior;
 const previousDay=input.value,key=(o.id||'')+'/'+previousDay,seq=++metricSequence;
 const paint=()=>{const m=R.metrics(rows,{asOf:current,previousDay,previous:metricHistory.key===key&&metricHistory.available?metricHistory.tasks:undefined});box.querySelector('summary').innerHTML=R.metricsHtml(m,'selection-metric-values');};metricPaint=paint;paint();
 if(o.previous){metricHistory={key,available:o.previousAvailable!==false,tasks:o.previous};paint();return;}
 if(!o.getHistory||metricKey===key)return;metricKey=key;
 Promise.resolve(o.getHistory(previousDay)).then(v=>{if(metricKey!==key)return;metricHistory={key,available:!!v.available,tasks:v.state?.tasks||[]};metricPaint();}).catch(()=>{if(metricKey===key){metricHistory={key,available:false};metricPaint();}});
}
function printMetricHistory(){return {previousDay:document.querySelector('#selectionMetrics input')?.value,previous:metricHistory.available?metricHistory.tasks:undefined};}
function printControls(){
 const d=document.getElementById('printDialog');if(!d||document.getElementById('printPages'))return;
 const p=document.createElement('div');p.className='print-settings';
 p.innerHTML=`<fieldset id="printMockupPresentation" hidden><legend>Мокап · печатная форма</legend><label><input type="checkbox" id="printMockupReadable" checked> Светлая компактная форма с читаемым шрифтом</label><label>Шрифт таблицы <select id="printMockupFont"><option value="9" selected>9 pt</option><option value="10">10 pt</option><option value="11">11 pt</option><option value="12">12 pt</option></select></label><label><input type="checkbox" id="printBarProgress" checked> Проценты рядом с полосами Ганта</label><small>Шрифт сохраняется на всех страницах. Количество листов рассчитывается по содержимому. Даты: дд.мм.гг.</small></fieldset><fieldset><legend>Выбор работ</legend><label><input type="checkbox" id="printIntervalOnly" checked> Только работы, попадающие в интервал</label><label>Пересечение по <select id="printIntervalBasis"><option value="current">Текущим срокам</option><option value="either">Текущим или базовым срокам</option></select></label></fieldset>
 <fieldset id="printColumns"><legend>Столбцы и подписи</legend><label>Сроки в таблице <select id="printDateLayout"><option value="ranges">2 столбца · текущий и базовый интервалы</option><option value="separate">4 столбца · начало и окончание каждого плана</option></select></label><label><input type="checkbox" id="printProgress" checked> Готовность, %</label><label><input type="checkbox" id="printDuration" checked> Длительность</label><label><input type="checkbox" id="printCurrent" checked> Текущие сроки</label><label><input type="checkbox" id="printBaseline" checked> Базовый план</label><label><input type="checkbox" id="printShift" checked> Сдвиг, дн.</label><label><input type="checkbox" id="printQuantity"> Выполнено / объём</label><label><input type="checkbox" id="printTaskNumbers" checked> № работы</label><label><input type="checkbox" id="printContractor"> Подрядчик</label><label><input type="checkbox" id="printComment"> Комментарий</label><label><input type="checkbox" id="printPredecessors"> Предшественники</label><label><input type="checkbox" id="printSuccessors"> Последователи</label><label><input type="checkbox" id="printTaskNames" checked> Название работы</label><label><input type="checkbox" id="printZone" checked> Зона / расположение</label><div id="printResourceOptions"><label><input type="checkbox" id="printResourceName"> Название ресурса на Ганте</label><label><input type="checkbox" id="printPeople"> Количество людей на Ганте</label></div><small>Без названий работ печатается зона. Если скрыть столбцы, календарь станет шире. При выводе связей добавляется столбец №; номера сохраняются при фильтрации.</small></fieldset>
 <fieldset><legend>Календарь и страницы</legend><div id="printFinishingOptions" hidden><label>Вид графика <select id="printFinishingView"><option value="floors">Разделы по этажам</option><option value="blocks">Список по блокам + Гант</option></select></label><label><input type="checkbox" id="printFinishingSectionDates"> Показывать сроки разделов по выбранным работам</label></div><label id="printCombinedSplitLabel" hidden><input type="checkbox" id="printCombinedSplit" checked> Кровля и кладка вместе, Инж.здания отдельно</label><label class="print-width-control">Ширина Ганта <input type="range" id="printGanttWidth" min="20" max="65" step="1" value="45" aria-label="Ширина Ганта"><output id="printGanttWidthValue" for="printGanttWidth">45% · таблица 55%</output></label><label><input type="checkbox" id="printFixedBars" checked> Фиксированная толщина полос Ганта</label><label>Толщина полос <select id="printBarThickness"><option value="1">1 мм</option><option value="1.5">1,5 мм</option><option value="2" selected>2 мм</option><option value="2.5">2,5 мм</option><option value="3">3 мм</option></select></label><small>Толщина одинакова во всех строках. При сильном сжатии листа уменьшается одинаково для всего графика.</small><label>Компоновка <select id="printLayout"><option value="readable">Читаемый размер · автоматически больше листов</option><option value="fit">Уместить в заданное число листов</option></select></label><label><input type="checkbox" id="printSectionBreaks" checked> Разделы с нового листа и повторять шапки</label><label>Линии сетки <select id="printGridDetail"><option value="auto">Автоматически по периоду</option><option value="day">Каждый день</option><option value="week">Недели</option><option value="month">Месяцы</option></select></label><label>Шкала дат <select id="printCalendarDetail"><option value="auto">Автоматически · без наложения дат</option><option value="day">Каждый день и день недели</option><option value="week">Недели · даты начала</option><option value="month">Месяцы</option></select></label><label><input type="checkbox" id="printFillHeight"> Подогнать под высоту листа · крупнее строки и текст</label><label><input type="checkbox" id="printGrid" checked> Печатать календарную сетку</label><label>Листов по высоте <select id="printPages"><option value="">Автоматически · читаемый размер</option>${[1,2,3,4,5,6,8,10].map(n=>`<option value="${n}">${n}</option>`).join('')}</select></label></fieldset>
 <fieldset><legend>Шапка документа</legend><label><input type="checkbox" id="printOverallProgress" checked> Общая готовность</label><label><input type="checkbox" id="printMetrics" checked> Остальные показатели</label><label>Шапка <select id="printHeader"><option value="filter">Заголовок по фильтрам</option><option value="full">Полная шапка графика</option><option value="none">Без шапки</option></select></label><label>Заголовок <input id="printTitle" placeholder="Автоматически по фильтрам"></label></fieldset><p class="print-help">Ширина: весь период или интервал на лист. Высота: число страниц независимо от ширины. Для 1–2 листов всего выберите «Ужать весь период».</p>`;
 d.querySelector('#printEstimate').before(p);
 d.querySelector('#cancelPrint').onclick=()=>d.close('cancel');
 const width=document.getElementById('printGanttWidth');width.oninput=()=>{document.getElementById('printGanttWidthValue').textContent=width.value+'% · таблица '+(100-width.value)+'%';};document.getElementById('printPages').disabled=true;d.addEventListener('change',e=>{if(e.target.id==='printMockupReadable')document.getElementById('printMockupFont').disabled=!e.target.checked;if(e.target.id==='printFixedBars')document.getElementById('printBarThickness').disabled=!e.target.checked||document.getElementById('printFixedBars').disabled;if(e.target.id==='printLayout')document.getElementById('printPages').disabled=e.target.value==='readable';if(e.target.id==='printTaskNames'){const zone=document.getElementById('printZone');if(!e.target.checked)zone.checked=true;zone.disabled=!e.target.checked;}});
}
function configurePrint({mode='gantt',context=true,quantityAvailable=false,profile='',sectionBreaks=true,finishing=false }={}){
 const d=document.getElementById('printDialog');
 document.getElementById('printFinishingOptions').hidden=!finishing||mode!=='gantt';document.getElementById('printCombinedSplitLabel').hidden=profile!=='combined-main';document.getElementById('printSectionBreaks').closest('label').hidden=profile==='combined-main';document.getElementById('printMockupPresentation').hidden=profile!=='mockup-block2'||mode!=='gantt';d.querySelector('h2').textContent=mode==='cut'?'Печать среза к базовому плану':mode==='facts'?'Печать факта по дням':'Печать календарной сетки';
 if(d.dataset.profile!==profile){document.getElementById('printFinishingView').value='floors';document.getElementById('printFinishingSectionDates').checked=false;
 document.getElementById('printSectionBreaks').checked=sectionBreaks;document.getElementById('printLayout').value='readable';document.getElementById('printPages').disabled=true;document.getElementById('printLinks').checked=false;document.getElementById('printZone').checked=context;document.getElementById('printFillHeight').checked=false;if(profile==='mockup-block2'){document.getElementById('printDuration').checked=true;document.getElementById('printShift').checked=false;document.getElementById('printMetrics').checked=false;document.getElementById('printZone').checked=false;document.getElementById('printSectionBreaks').checked=false;document.getElementById('printFillHeight').checked=false;document.getElementById('printDateLayout').value='separate';document.getElementById('printGanttWidth').value='55';document.getElementById('printGanttWidthValue').textContent='55% · таблица 45%';document.getElementById('printBarThickness').value='1.5';}if(profile==='combined-main'){for(const id of ['printDuration','printMetrics','printSectionBreaks','printFillHeight','printBarProgress'])document.getElementById(id).checked=false;document.getElementById('printZone').checked=true;document.getElementById('printCombinedSplit').checked=true;document.getElementById('printDateLayout').value='ranges';document.getElementById('printGanttWidth').value='52';document.getElementById('printGanttWidthValue').textContent='52% · таблица 48%';document.getElementById('printBarThickness').value='1.5';}d.dataset.profile=profile;}
 for(const id of ['printCurrent','printBaseline','printShift','printDuration'])document.getElementById(id).disabled=mode==='facts';
 document.getElementById('printResourceOptions').hidden=mode!=='gantt';
 document.getElementById('printQuantity').disabled=!quantityAvailable;
 document.getElementById('printLinks').disabled=mode!=='gantt';document.getElementById('printDateLayout').disabled=mode==='facts';
 document.getElementById('printFixedBars').disabled=mode!=='gantt';document.getElementById('printBarThickness').disabled=mode!=='gantt'||!document.getElementById('printFixedBars').checked;document.getElementById('printGanttWidth').disabled=mode!=='gantt';document.getElementById('printGrid').disabled=mode==='cut';document.getElementById('printCalendarDetail').disabled=mode!=='gantt';
 document.getElementById('printZone').disabled=!document.getElementById('printTaskNames').checked;
 if(document.getElementById('printZone').disabled)document.getElementById('printZone').checked=true;
}
function printOptions(fallback){const checked=id=>document.getElementById(id)?.checked!==false;return {
 profile:document.getElementById('printDialog')?.dataset.profile,combinedSplit:checked('printCombinedSplit'),mockupReadable:document.getElementById('printDialog')?.dataset.profile==='mockup-block2'&&checked('printMockupReadable'),showBarProgress:checked('printBarProgress'),showResourceName:!!document.getElementById('printResourceName')?.checked,showPeople:!!document.getElementById('printPeople')?.checked,mockupFontSize:+document.getElementById('printMockupFont')?.value||9,fixedBars:checked('printFixedBars'),barThickness:+document.getElementById('printBarThickness')?.value||2,ganttWidth:+document.getElementById('printGanttWidth')?.value||45,layout:document.getElementById('printLayout')?.value||'readable',sectionBreaks:checked('printSectionBreaks'),showOverallProgress:checked('printOverallProgress'),showTaskNumbers:checked('printTaskNumbers'),showContractor:!!document.getElementById('printContractor')?.checked,showComment:!!document.getElementById('printComment')?.checked,showPredecessors:!!document.getElementById('printPredecessors')?.checked,showSuccessors:!!document.getElementById('printSuccessors')?.checked,showMetrics:checked('printMetrics'),metricHistory:printMetricHistory(),gridDetail:document.getElementById('printGridDetail')?.value||'auto',compactWorkNames:true,dateLayout:document.getElementById('printDateLayout')?.value||'ranges',fillHeight:!!document.getElementById('printFillHeight')?.checked,showProgress:checked('printProgress'),showDuration:checked('printDuration'),showCurrent:checked('printCurrent'),showBaseline:checked('printBaseline'),showShift:checked('printShift'),showQuantity:!document.getElementById('printQuantity')?.disabled&&!!document.getElementById('printQuantity')?.checked,showContext:checked('printZone'),
 finishingView:document.getElementById('printFinishingView')?.value,finishingSectionDates:!!document.getElementById('printFinishingSectionDates')?.checked,
 calendarDetail:document.getElementById('printCalendarDetail')?.value||'auto',showGrid:checked('printGrid'),showTaskNames:checked('printTaskNames'),intervalOnly:!!document.getElementById('printIntervalOnly')?.checked,intervalBasis:document.getElementById('printIntervalBasis')?.value||'current',targetPages:+document.getElementById('printPages')?.value||0,hideHeader:document.getElementById('printHeader')?.value==='none',printTitleOverride:document.getElementById('printTitle')?.value.trim()||undefined,title:document.getElementById('printHeader')?.value==='full'?fallback:title(fallback)};}
function pageEstimate(rows,o,pages=window.GPR_REPORT.plan(rows,o.start,o.end,o.paper,o.span,o.mode,o.targetPages,o)){
 if(window.GPR_REPORT.isReadableMockup(o))return 'Работ: '+rows.filter(t=>!t.summary).length+' · Предварительно листов: '+pages.length+' · Шрифт '+window.GPR_REPORT.mockupFontSize(o)+' pt. Точное разбиение — в предпросмотре; размер текста сохраняется.';const max=Math.max(...pages.map(p=>p.rows.length));
 return 'Работ: '+rows.filter(t=>!t.summary).length+' · Листов: '+pages.length+(o.layout==='readable'?' · читаемый размер; число листов не ограничено':' · принудительное сжатие')+(max>45?' · Плотная печать: текст будет мелким; увеличьте число листов.':'.');
}
function compactControls(host){
 if(document.getElementById('mainFilterRow'))return;
 document.body.classList.add('unified-controls');
 const main=document.createElement('div');main.id='mainFilterRow';main.className='compact-control-row';
 const calendar=document.createElement('div');calendar.id='calendarControlRow';calendar.className='compact-control-row';
 const more=document.createElement('details');more.id='moreControls';more.className='compact-more';more.innerHTML='<summary id="moreControlsCaption">Дополнительно</summary><div class="compact-options"></div>';
 const content=more.querySelector('div');host.append(main,calendar,more);
 const move=(id,target)=>{const el=document.getElementById(id);if(!el||target.contains(el))return;const parent=el.parentElement;target.append(parent.tagName==='LABEL'?parent:el);};
 const facade=!!document.getElementById('fStage');
 for(const id of facade?['segGroup','fCat','fStage','fSearch','lookAhead']:['rowMode','groupFilter','search','lookAhead','hideDone'])move(id,main);
 for(const filter of host.querySelectorAll('.multi-filter'))main.append(filter);
 for(const id of facade?['facadeRangeStart','facadeRangeEnd','facadePeriodOnly','segZoom','showLinks','bToday','bCollapse','bReset']:['rangeStart','rangeEnd','periodOnly','zooms','showLinks','collapse'])move(id,calendar);
 move('calendarFacts',calendar);
 move('contractorColumn',calendar);
 for(const id of ['includeOverdue','compact','nameWidth','quantityColumns',...(facade?['fCrit','fSort','fType','fCon','cutDate','refreshCut']:['baselineSelect','reportDate','compareDate','compare'])])move(id,content);
 for(const el of [...host.querySelectorAll('.extra-settings,.mock-legend,.legend')])if(!more.contains(el))content.append(el);
 for(const el of [...host.querySelectorAll('.controls,.mock-toolbar,.workspace-tools')])if(!el.children.length&&!el.id)el.remove();
 const refresh=()=>{
  const ids=['fCat','fStage','fType','fCon','fSearch','search','groupFilter','lookAhead','fin-building','fin-block','fin-floor','fin-category','fin-contractor','fin-type'];
  let n=Object.values(state).reduce((sum,values)=>sum+values.size,0);
  for(const id of ids){const el=document.getElementById(id);if(el?.value)n++;}
  for(const id of ['hideDone','includeOverdue','periodOnly','facadePeriodOnly'])if(document.getElementById(id)?.checked)n++;
  document.getElementById('moreControlsCaption').textContent='Дополнительно'+(n?' · активных фильтров: '+n:'');
  const fin=document.getElementById('finishingFilters');if(fin&&fin.parentElement!==main.parentElement){main.before(fin);}
 };
 host.addEventListener('change',()=>requestAnimationFrame(refresh));host.addEventListener('input',()=>requestAnimationFrame(refresh));
 host.addEventListener('click',e=>{requestAnimationFrame(refresh);});
 new MutationObserver(()=>{const fin=document.getElementById('finishingFilters');if(fin&&fin.parentElement!==main.parentElement){main.before(fin);}}).observe(host,{childList:true,subtree:true});
 refresh();
}
const factSpans=[1,14,28,35,40,45];
const calendarScroll=new WeakMap;
const factToday=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Moscow'});
const factDate=value=>Date.parse(String(value||'').slice(0,10)+'T00:00:00Z');
function calendar(host,tasks,start,end,editable,save){
 const first=factDate(start),last=factDate(end),validPeriod=Number.isFinite(first+last)&&last>=first&&last-first<730*DAY;
 const savedSpan=Number(host.dataset.factSpan),span=factSpans.includes(savedSpan)?savedSpan:14,single=span===1;
 if(!validPeriod&&!single){
  host.innerHTML='<p class="fact-note">Укажите период от 1 до 730 дней. <button id="factToday" type="button" class="btn">Сегодня</button></p>';
  host.querySelector('#factToday').onclick=()=>{
   host.dataset.factSpan='1';host.dataset.factDay=factToday();redraw();
  };
  return;
 }
 const period=start+':'+end;
 const samePeriod=host.dataset.factPeriod===period;
 const pageCount=validPeriod?Math.ceil(((last-first)/DAY+1)/span):0;
 const offset=single?0:samePeriod?Math.max(0,Math.min(pageCount-1,Number(host.dataset.factOffset)||0)):0;
 const selectedDay=Number.isFinite(factDate(host.dataset.factDay))?host.dataset.factDay:factToday();
 const from=single?factDate(selectedDay):first+offset*span*DAY;
 const to=single?from:Math.min(last,from+(span-1)*DAY);
 const days=[];
 for(let d=from;d<=to;d+=DAY){
  const date=new Date(d);
  days.push({iso:date.toISOString().slice(0,10),sunday:date.getUTCDay()===0});
 }
 const previous=host.querySelector('.fact-scroll');
 const windowKey=single?'day:'+selectedDay:period+':'+span+':'+offset;
 let scrolls=calendarScroll.get(host);
 if(!scrolls||!samePeriod){
  scrolls={};
  calendarScroll.set(host,scrolls);
 }
 if(previous&&samePeriod){
  const key=previous.dataset.factWindow.startsWith('day:')?'day':'period';
  scrolls[key]={key:previous.dataset.factWindow,left:previous.scrollLeft,top:previous.scrollTop};
 }
 if(!samePeriod)host.dataset.factOffset='0';
 host.dataset.factPeriod=period;
 const onlyForDay=single&&host.dataset.factDayFilter!=='0';
 const showQuantity=quantity();
 const number=n=>Number(n||0).toLocaleString('ru-RU');
 const dateLabel=({iso})=>iso.slice(8)+'.'+iso.slice(5,7)+'.'+iso.slice(0,4);
 const rows=tasks.filter(t=>{
  if(t.summary)return false;
  if(!onlyForDay||t.facts?.[selectedDay]!=null)return true;
  const start=factDate(t.start??t.finish),end=factDate(t.finish??t.start);
  return start<=from&&from<=end;
 });
 host.innerHTML=`<div class="fact-toolbar">
  <button type="button" class="btn" id="factPrev" aria-label="Предыдущий интервал" ${!single&&offset===0?'disabled':''}>←</button>
  ${single?`<input id="factDay" type="date" aria-label="Дата факта" value="${selectedDay}">`:
   `<span aria-live="polite">${dateLabel(days[0])} — ${dateLabel(days.at(-1))}</span>`}
  <button type="button" class="btn" id="factNext" aria-label="Следующий интервал" ${!single&&offset===pageCount-1?'disabled':''}>→</button>
  <select id="factSpan" aria-label="Дней в календаре факта">${factSpans.map(n=>`<option value="${n}" ${n===span?'selected':''}>${n===1?'1 день':n+' дней'}</option>`).join('')}</select>
  <button type="button" class="btn" id="factToday">Сегодня</button>
  ${single?`<label class="fact-day-filter"><input id="factDayFilter" type="checkbox" ${onlyForDay?'checked':''}> Работы на эту дату</label>`:''}
 </div>
 <p class="fact-note">${editable?'Введите прирост объёма за день. Новое число заменяет запись, пустая ячейка удаляет её. Для ввода задайте объём работы в карточке.':'Дневной прирост объёма по сохранённым записям.'}</p>
 ${rows.length?`<div class="fact-scroll ${single?'fact-single-day':''}" data-fact-window="${esc(windowKey)}" tabindex="0" role="region" aria-label="Дневной факт по работам"
  style="--fact-day-count:${days.length};--fact-quantity-width:${showQuantity?'7.5rem':'0px'}">
  <table class="fact-calendar"><thead><tr><th scope="col">Работа / расположение</th><th scope="col">Готово</th>
  ${showQuantity?'<th scope="col" class="fact-quantity">Выполнено / объём</th>':''}
  ${days.map(d=>`<th scope="col" class="${d.sunday?'sunday-date':''}">${dateLabel(d).slice(0,5)}</th>`).join('')}
  </tr></thead><tbody>${rows.map(t=>`<tr><th scope="row"><b>${esc(t.name)}</b><small>${esc(t.context||'')}</small></th>
   <td>${esc(t.percentLabel||'0%')}</td>${showQuantity?`<td>${number(done(t))} / ${esc(t.vol??'—')} ${esc(t.unit)}</td>`:''}
   ${days.map(({iso,sunday})=>`<td class="${sunday?'sunday-band':''}">${editable&&t.vol>0?
    `<input type="number" min="0" step="any" inputmode="decimal" data-fact-task="${esc(t.id)}" data-fact-day="${iso}" value="${esc(t.facts?.[iso]??'')}" aria-label="Факт ${esc(t.name)} ${iso}" placeholder="—" title="${esc(t.unit||'Дневной объём')}">`:
    esc(t.facts?.[iso]??'—')}</td>`).join('')}</tr>`).join('')}</tbody></table>
  </div>`:`<p class="fact-note">${onlyForDay?'На выбранную дату нет работ. Снимите фильтр «Работы на эту дату» для внеплановой записи.':'По выбранным фильтрам нет работ.'}</p>`}`;
 const scroll=host.querySelector('.fact-scroll'),position=scrolls[single?'day':'period'];
 if(scroll&&position?.key===windowKey){scroll.scrollLeft=position.left;scroll.scrollTop=position.top;}
 const setDay=day=>{
  if(!Number.isFinite(factDate(day)))return;
  host.dataset.factDay=day;
  redraw();
 };
 const navigate=step=>{
  if(single){setDay(new Date(from+step*DAY).toISOString().slice(0,10));return;}
  host.dataset.factOffset=offset+step;
  redraw();
 };
 host.querySelector('#factPrev').onclick=()=>navigate(-1);
 host.querySelector('#factNext').onclick=()=>navigate(1);
 host.querySelector('#factToday').onclick=()=>{if(!single)host.dataset.factPeriodSpan=span;host.dataset.factSpan='1';setDay(factToday());};
 host.querySelector('#factSpan').onchange=e=>{
  const next=Number(e.target.value);
  if(!single&&next!==1)host.dataset.factOffset='0';
  if(single&&next!==1){
   const previousSpan=Number(host.dataset.factPeriodSpan);
   if(previousSpan!==next)host.dataset.factOffset='0';
  }
  if(!single)host.dataset.factPeriodSpan=span;
  host.dataset.factSpan=next;
  redraw();
 };
 if(single){
  host.querySelector('#factDay').onchange=e=>setDay(e.target.value);
  host.querySelector('#factDayFilter').onchange=e=>{host.dataset.factDayFilter=e.target.checked?'1':'0';redraw();};
 }
 for(const input of host.querySelectorAll('[data-fact-task]')){
  input.onkeydown=e=>{if(e.key==='Enter')input.blur();};
  input.onchange=async()=>{
   input.disabled=true;
   try{await save(input.dataset.factTask,input.dataset.factDay,input.value);}
   catch(e){alert(e.message||String(e));input.disabled=false;input.focus();}
   finally{input.disabled=false;}
  };
 }
}
root.GPR_WORKSPACE={renderMetrics,printMetricHistory,mount,options,dimensionFilters,refreshFilters,filterChanged,clearFilters,filterSnapshot,restoreFilters,selection,accepts,active,quantity,facts,asOf,done,putFact,quantityCell,showContractor,contractorValue,title,printControls,configurePrint,printOptions,pageEstimate,calendar,esc};
})(window);











