'use strict';
(function(root){
const fields=['rowMode','groupFilter','search','lookAhead','hideDone','includeOverdue','compact','nameWidth',
 'rangeStart','rangeEnd','periodOnly','showLinks','startReminderOnly','calendarFacts','contractorColumn','quantityColumns',
 'fCat','fStage','fType','fCon','fSearch','fSort','fCrit','showPlannedRate','showActualRate','liftsMilestones',
 'facadeRangeStart','facadeRangeEnd','facadePeriodOnly','statusDate'];
const cutFields=['a','b','changes','adjusted','comment'];
const tag='view=';
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const byId=id=>document.getElementById(id);
const read=el=>el?.type==='checkbox'?el.checked:el?.value;
function defaultPeriod(day){
 const date=new Date(day+'T00:00:00Z');
 const end=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+2,0));
 date.setUTCDate(date.getUTCDate()-14);
 return [date,end].map(value=>value.toISOString().slice(0,10));
}
function write(el,value){
 if(!el)return;
 if(el.type==='checkbox'){if(typeof value==='boolean')el.checked=value;return;}
 if(typeof value!=='string'||value.length>500)return;
 if(el.tagName==='SELECT'&&![...el.options].some(option=>option.value===value))return;
 el.value=value;
}
function decode(url,schedule){
 try{
  const hash=new URL(url).hash.slice(1);
  if(!hash.startsWith(tag)||hash.length>100000)return null;
  const data=JSON.parse(decodeURIComponent(hash.slice(tag.length)));
  return isRecord(data)&&data.v===1&&data.schedule===schedule?data:null;
 }catch{return null;}
}
function link(url,data){
 const result=new URL(url);
 result.search='';
 result.searchParams.set('schedule',data.schedule);
 result.hash=tag+encodeURIComponent(JSON.stringify({...data,v:1}));
 return result.href;
}
function sheetsFormula(url,label){
 const quote=value=>'"'+value.replaceAll('"','""')+'"';
 return `=HYPERLINK(${quote(url)},${quote(label)})`;
}
function sheetsCell(anchor){
 const table=document.createElement('table');
 const cell=table.createTBody().insertRow().insertCell();
 cell.dataset.sheetsValue=JSON.stringify({'1':2,'2':anchor.textContent});
 cell.dataset.sheetsFormula=sheetsFormula(anchor.href,anchor.textContent);
 cell.append(anchor);
 return table.outerHTML;
}
async function copy(url,label,status,format){
 const forSheets=format==='sheets';
 const caption=forSheets?(label.replace(/[\t\r\n\u2028\u2029]+/g,' ').trim()||'График'):label;
 if(caption&&(format==='label'||forSheets)&&navigator.clipboard?.write&&root.ClipboardItem){
  const anchor=document.createElement('a');
  anchor.textContent=caption;
  anchor.href=url;
  const html=forSheets?sheetsCell(anchor):anchor.outerHTML;
  try{
   await navigator.clipboard.write([new ClipboardItem({
    'text/plain':new Blob([url],{type:'text/plain'}),
    'text/html':new Blob([html],{type:'text/html'})
   })]);
   status.textContent=forSheets?'Вставьте ссылку с подписью в ячейку Google Таблиц':'Ссылка с подписью скопирована';
   return;
  }catch{}
 }
 if(forSheets){
  const fallback=status.parentElement.querySelector('.share-link-fallback');
  fallback.href=url;
  fallback.textContent=caption;
  fallback.hidden=false;
  const range=document.createRange();
  range.selectNode(fallback);
  const selection=root.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  status.textContent='Скопируйте выделенную подпись и вставьте её в ячейку';
  return;
 }
 try{
  await navigator.clipboard.writeText(url);
  status.textContent=label?'Скопирована обычная ссылка':'Ссылка скопирована';
 }catch{
  const input=status.parentElement.querySelector('.share-fallback');
  input.hidden=false;input.value=url;input.select();
  status.textContent='Скопируйте выделенную ссылку';
 }
}
function mount({host,tabs,cuts,schedule,title,workspace,facade=false,extra,applyExtra,activate,render}){
 const modal=document.createElement('dialog');
 modal.className='view-filters-modal';
 modal.setAttribute('aria-labelledby','viewFilterTitle');
 const inline=document.createElement('section');
 inline.className='view-filters-inline';
 inline.hidden=true;
 const filters=document.createElement('div');
 filters.className='view-filters';
 filters.id='scheduleViewPanel';
 filters.innerHTML=`<header><h2 id="viewFilterTitle">Фильтры</h2><button class="btn view-filter-close" type="button" aria-label="Закрыть панель">×</button></header>
  <div class="view-filter-content">
   <div class="view-filter-grid">
    <section><h3>Объект</h3><div data-fields="object"></div></section>
    <section><h3>Работы</h3><div data-fields="work"></div></section>
    <section><h3>Период</h3><div data-fields="period"><div class="view-dates"></div></div></section>
   </div>
   <div class="view-display-controls"></div>
  </div>
  <footer><button class="btn view-reset" type="button">Сбросить фильтры</button><button class="btn dark view-apply" type="button">Применить</button></footer>`;
 inline.append(filters);
 host.append(modal);
 const content=filters.querySelector('.view-filter-content');
 const grid=filters.querySelector('.view-filter-grid');
 const display=filters.querySelector('.view-display-controls');
 const dates=grid.querySelector('.view-dates');
 const titlebar=host.querySelector('.titlebar'),access=host.querySelector('.accessbar');
 const navigation=document.createElement('nav');
 navigation.className='view-navigation';
 const forecast=host.querySelector('a[href="forecast.html"]');
 navigation.append(...[forecast,tabs].filter(Boolean));
 const rowMode=byId('rowMode');
 if(rowMode){
  rowMode.classList.add('view-row-mode');
  navigation.append(rowMode);
 }
 titlebar.after(navigation);
 const summary=document.createElement('div');
 summary.className='view-summary';
 summary.innerHTML='<span class="view-selection"></span><div class="view-quick"></div><div class="view-summary-actions"><button class="btn view-filter-toggle" type="button" aria-controls="scheduleViewPanel" aria-expanded="false">Фильтры</button><button class="btn view-display-toggle" type="button" aria-controls="scheduleViewPanel" aria-expanded="false">Вид</button></div>';
 navigation.after(summary);
 summary.after(inline);
 const quick=summary.querySelector('.view-quick');
 const summaryActions=summary.querySelector('.view-summary-actions');
 const filterButton=summary.querySelector('.view-filter-toggle');
 const displayButton=summary.querySelector('.view-display-toggle');
 const quickPeriod=document.createElement('details');
 quickPeriod.className='view-quick-period';
 quickPeriod.innerHTML=`<summary class="btn"></summary><form class="view-menu view-period-form">
  <div class="view-period-fields"><label>С <input type="date" name="start" min="1900-01-01" max="2200-12-31" required></label>
  <label>По <input type="date" name="end" min="1900-01-01" max="2200-12-31" required></label></div>
  <button class="btn dark" type="submit">Применить</button></form>`;
 const metricBar=document.createElement('div');
 metricBar.className='view-metrics';
 inline.after(metricBar);
 const share=document.createElement('details');
 share.className='view-share';
 share.innerHTML='<summary class="btn dark">Поделиться</summary><div class="view-menu"><label>Подпись ссылки <input type="text" maxlength="160"></label><button class="btn" type="button" data-copy="url">Скопировать ссылку</button><button class="btn" type="button" data-copy="label">Скопировать с подписью</button><button class="btn" type="button" data-copy="sheets">Скопировать для Google Таблиц</button><input class="share-fallback" aria-label="Ссылка на текущий вид" readonly hidden><a class="share-link-fallback" hidden></a><p role="status"></p></div>';
 const more=document.createElement('details');
 more.className='view-more';
 more.innerHTML='<summary class="btn">Ещё</summary><div class="view-menu"></div>';
 const actions=more.querySelector('.view-menu');
 for(const el of titlebar.querySelectorAll(':scope > button'))actions.append(el);
 const switcher=byId('scheduleSelect')?.closest('label');
 if(switcher){
  switcher.classList.add('view-schedule-switch');
  titlebar.querySelector('h1').after(switcher);
 }
 if(access)actions.append(access);
 const undo=host.querySelector('[data-undo-last]');
 if(undo){undo.classList.add('view-undo');titlebar.append(undo);}
 titlebar.append(share,more);
 for(const el of titlebar.querySelectorAll(':scope > .today'))display.append(el);
 display.append(...['mainFilterRow','calendarControlRow','moreControls','criticalToolbar'].map(byId).filter(Boolean));
 for(const el of host.querySelectorAll(':scope > .controls,:scope > .mock-toolbar,:scope > #ctl'))display.append(el);
 if(cuts?.panel)display.prepend(cuts.panel);
 for(const id of ['facadePeriodNotice','cutNotice']){
  const notice=byId(id);
  if(notice)grid.querySelector('[data-fields="period"]').append(notice);
 }
 const mobileModes=document.createElement('div');
 mobileModes.className='seg mobile-view-modes';
 mobileModes.innerHTML='<button type="button" data-mobile-mode="list">Список</button><button type="button" data-mobile-mode="gantt">Гант</button>';
 metricBar.after(mobileModes);
 const mql=root.matchMedia('(max-width: 760px)');
 const wide=root.matchMedia('(min-width: 1500px)');
 const widthControl=byId('nameWidth')?.closest('label');
 const widthHome=widthControl?.parentElement;
 if(widthControl)widthControl.classList.add('view-name-width');
 function showWidthControl(){
  if(!widthControl)return;
  if(mql.matches)widthHome.append(widthControl);
  else displayButton.before(widthControl);
 }
 showWidthControl();
 const dateIds=facade?['facadeRangeStart','facadeRangeEnd']:['rangeStart','rangeEnd'];
 const groups={
  object:['fin-building','combined-building','buildings','fin-block','fin-floor','combined-direction','combined-reservoir','liftGroups','fStage','groupFilter'],
  work:['fin-contractor','contractors','fin-category','fin-type','names','fType','fCat',facade?'fSearch':'search','hideDone','startReminderOnly'],
  period:[...dateIds,'lookAhead','periodOnly','facadePeriodOnly','includeOverdue']
 };
 const resetIds=Object.values(groups).flat().filter(id=>byId(id));
 let mobileMode='list',applied=false,active=false,mode='',defaults={},selectionCount=0;
 function control(key){
  const field=byId(key);
  return host.querySelector(`[data-key="${key}"]`)||(host.contains(field)?field:null);
 }
 function wrapper(el){
  return el?.parentElement?.tagName==='LABEL'?el.parentElement:el;
 }
 function place(target,items){
  const nodes=items.filter(Boolean);
  for(let i=0;i<nodes.length;i++){
   if(target.children[i]!==nodes[i])target.insertBefore(nodes[i],target.children[i]||null);
  }
 }
 function arrange(){
  const showQuick=mode!=='filters'&&!cuts?.active;
  const compactSets=[['combined-direction','combined-building'],['fin-building','fin-block'],['buildings','liftGroups'],['fStage'],['groupFilter']];
  const compact=compactSets.find(keys=>keys.some(key=>{const el=control(key);return el&&!el.hidden;}))||[];
  const moreKeys=wide.matches?['fin-floor','fin-contractor','contractors']:[];
  const primary=[...compact,...moreKeys].map(control).filter(el=>el&&!el.hidden).map(wrapper);
  for(const picker of primary.filter(el=>el?.classList.contains('multi-filter'))){
   if(!picker.querySelector('.view-picker-options')){
    const options=document.createElement('div');
    options.className='view-picker-options';
    options.append(...[...picker.children].filter(el=>el.tagName!=='SUMMARY'));
    picker.append(options);
   }
   const selected=[...picker.querySelectorAll('.multi-options input:checked')].map(el=>el.parentElement.textContent.trim());
   const label=picker.firstElementChild;
   const name=({'combined-direction':'Направление','combined-building':'Здание'})[picker.dataset.key];
   const caption=name?`${name} · ${selected.length===1?selected[0]:selected.length||'все'}`:selected.length===1?selected[0]:label.textContent;
   label.dataset.caption=caption;
   label.title=caption;
   label.setAttribute('aria-label',caption);
  }
  const search=wide.matches?control(facade?'fSearch':'search'):null;
  if(showQuick){
   if(mql.matches&&quickPeriod.parentElement!==summaryActions)summaryActions.prepend(quickPeriod);
   place(quick,[...primary,mql.matches?null:quickPeriod,search]);
  }

  for(const [group,keys] of Object.entries(groups)){
   const items=keys.filter(key=>!dateIds.includes(key)).map(key=>wrapper(control(key)))
    .filter(el=>el&&(!showQuick||!primary.includes(el)&&el!==search));
   const target=grid.querySelector(`[data-fields="${group}"]`);
   place(target,group==='period'?[dates,...items]:items);
  }
  place(dates,dateIds.map(id=>wrapper(byId(id))));
  if(!showQuick)quickPeriod.remove();
  const holiday=display.querySelector('.holiday-reference');
  if(holiday)dates.after(holiday);
  host.classList.toggle('view-wide-controls',showQuick);
  const caption=selectionCount?`Фильтры · ${selectionCount}`:'Фильтры';
  if(filterButton.textContent!==caption)filterButton.textContent=caption;
 }
 function showPanel(next){
  mode=next;
  grid.hidden=mode!=='filters';
  display.hidden=mode!=='display';
  filters.querySelector('h2').textContent=mode==='display'?'Настройки вида':'Фильтры';
  filters.querySelector('.view-reset').hidden=mode!=='filters';
  filterButton.setAttribute('aria-expanded',String(mode==='filters'));
  displayButton.setAttribute('aria-expanded',String(mode==='display'));
  if(mql.matches){
   inline.hidden=true;
   if(filters.parentElement!==modal)modal.append(filters);
   if(mode&&!modal.open)modal.showModal();
   if(!mode&&modal.open)modal.close();
  }else{
   if(modal.open)modal.close();
   if(filters.parentElement!==inline)inline.append(filters);
   inline.hidden=!mode;
  }
  for(const item of host.querySelectorAll('.view-quick details[open],.view-filter-grid .multi-filter[open]'))item.open=false;
  arrange();
 }
 function reflectMobile(){
  const show=!!tabs.querySelector('[data-view="gantt"].on')&&!byId('calendarFacts')?.checked;
  mobileModes.hidden=!show;
  document.body.classList.toggle('view-mobile-list',mql.matches&&show&&mobileMode==='list');
  document.body.classList.toggle('view-mobile-gantt',mql.matches&&show&&mobileMode==='gantt');
  for(const button of mobileModes.querySelectorAll('button')){
   const selected=button.dataset.mobileMode===mobileMode;
   button.classList.toggle('on',selected);button.setAttribute('aria-pressed',String(selected));
  }
 }
 function update(){
  const selected=root.GPR_WORKSPACE.filterSnapshot().values;
  const bits=[];
  for(const [key,values] of Object.entries(selected)){
   const control=host.querySelector('[data-key="'+CSS.escape(key)+'"]');
   const labels=[...(control?.querySelectorAll('.multi-options input:checked')||[])].map(input=>input.parentElement.textContent.trim());
   if(labels.length)bits.push(labels.length<=2?labels.join(', '):(control.querySelector('summary')?.textContent||String(values.length)));
   else if(values.length)bits.push(values.join(', '));
  }
  for(const id of ['fStage','fCat','fCon','groupFilter','lookAhead','fSearch','search']){
   const el=byId(id);
   if(el?.value)bits.push(el.selectedOptions?.[0]?.textContent||el.value);
  }
  if(byId('hideDone')?.checked)bits.push('Без завершённых');
  if(byId('startReminderOnly')?.checked)bits.push('Уточнить старт');
  const label=bits.join(' · ');
  selectionCount=bits.length;
  const dates=cuts?.active?['a','b'].map(key=>cuts.el(key).value):[facade?'facadeRangeStart':'rangeStart',facade?'facadeRangeEnd':'rangeEnd'].map(id=>byId(id)?.value);
  const period=dates.every(Boolean)?dates.map(date=>date.slice(5).split('-').reverse().join('.')).join('–'):'';
  const display=[label,period].filter(Boolean).join(' · ');
  summary.firstElementChild.textContent=display||'Весь график';
  summary.firstElementChild.title=display;
  const periodLabel=quickPeriod.firstElementChild;
  periodLabel.textContent=period||'Период';
  periodLabel.setAttribute('aria-label',period?'Период '+period:'Период');
  arrange();
  share.hidden=!active;
  reflectMobile();
  return label;
 }
 function snapshot(){
  return {schedule:schedule(),tab:tabs.querySelector('[data-view].on')?.dataset.view,
   fields:Object.fromEntries(fields.filter(id=>byId(id)).map(id=>[id,read(byId(id))])),
   filters:root.GPR_WORKSPACE.filterSnapshot(),
   cut:cuts?.active?Object.fromEntries(cutFields.map(key=>[key,read(cuts.el(key))])):undefined,
   mobileMode,critical:[...byId('criticalToolbar').querySelectorAll('input,select')].map(read),extra:extra?.()};
 }
 async function ready(){
  active=true;update();
  if(applied)return;
  applied=true;
  defaults=Object.fromEntries(resetIds.map(id=>[id,read(byId(id))]));
  const data=decode(root.location.href,schedule());
  if(!data)return;
  if(isRecord(data.fields))for(const id of fields)write(byId(id),data.fields[id]);
  root.GPR_WORKSPACE.restoreFilters(data.filters);
  if(data.mobileMode==='list'||data.mobileMode==='gantt')mobileMode=data.mobileMode;
  if(Array.isArray(data.critical))byId('criticalToolbar').querySelectorAll('input,select').forEach((el,index)=>write(el,data.critical[index]));
  applyExtra?.(data.extra);
  if(isRecord(data.cut)&&cuts){
   cuts.restoreColumns();
   for(const key of cutFields)write(cuts.el(key),data.cut[key]);
   if(typeof data.cut.comment==='boolean')cuts.columns.comment=data.cut.comment;
  }
  document.body.classList.toggle('quantity-columns',root.GPR_WORKSPACE.quantity());
  document.body.classList.toggle('compact-rows',!!byId('compact')?.checked);
  document.documentElement.style.setProperty('--name-width',byId('nameWidth')?.value+'px');
  await activate(data.tab,data.cut);
  update();
 }
 const periodForm=quickPeriod.querySelector('form');
 const periodInputs=[periodForm.elements.start,periodForm.elements.end];
 const popups=[quickPeriod,share,more];
 function positionMenu(popup,menu=popup.querySelector('.view-menu')){
  const anchor=popup.firstElementChild.getBoundingClientRect();
  const gap=8,viewportWidth=document.documentElement.clientWidth;
  const left=Math.max(gap,Math.min(anchor.right-menu.offsetWidth,viewportWidth-menu.offsetWidth-gap));
  const below=root.innerHeight-anchor.bottom-2*gap,above=anchor.top-2*gap;
  const openAbove=below<menu.scrollHeight&&above>below;
  const height=Math.max(0,openAbove?above:below);
  menu.style.left=left+'px';
  menu.style.maxHeight=height+'px';
  menu.style.top=(openAbove?anchor.top-gap-Math.min(menu.offsetHeight,height):anchor.bottom+gap)+'px';
 }
 for(const popup of popups)popup.addEventListener('toggle',()=>{
  if(!popup.open)return;
  for(const other of popups)if(other!==popup)other.open=false;
  positionMenu(popup);
 });
 root.addEventListener('resize',()=>{for(const popup of popups)if(popup.open)positionMenu(popup);});
 quickPeriod.firstElementChild.addEventListener('click',()=>{
  if(quickPeriod.open)return;
  periodInputs.forEach((input,index)=>{input.value=byId(dateIds[index]).value;input.setCustomValidity('');});
 });
 periodForm.oninput=()=>periodInputs[1].setCustomValidity('');
 periodForm.onsubmit=event=>{
  event.preventDefault();
  const [start,end]=periodInputs.map(input=>input.value);
  const duration=(Date.parse(end)-Date.parse(start))/86400000;
  if(duration<0||duration>=730){
   periodInputs[1].setCustomValidity(duration<0?'Укажите окончание не раньше начала.':'Выберите период не более 730 дней.');
   periodInputs[1].reportValidity();
   return;
  }
  byId(dateIds[0]).value=start;
  byId(dateIds[1]).value=end;
  byId(dateIds[1]).dispatchEvent(new Event('change',{bubbles:true}));
  quickPeriod.open=false;
  quickPeriod.firstElementChild.focus();
 };
 const close=()=>showPanel('');
 filters.querySelector('.view-filter-close').onclick=close;
 filters.querySelector('.view-apply').onclick=close;
 filters.querySelector('.view-reset').onclick=()=>{
  root.GPR_WORKSPACE.clearFilters();
  for(const [id,value] of Object.entries(defaults))write(byId(id),value);
  applyExtra?.({...extra?.(),kpi:''});
  render();update();
 };
 filterButton.onclick=()=>showPanel(mode==='filters'?'':'filters');
 displayButton.onclick=()=>showPanel(mode==='display'?'':'display');
 quick.addEventListener('toggle',event=>{
  const selected=event.target;
  if(selected.tagName==='DETAILS'&&selected.open){
   for(const item of quick.querySelectorAll('details[open]'))if(item!==selected)item.open=false;
   const menu=selected.querySelector('.view-picker-options');
   if(menu)positionMenu(selected,menu);
  }
 },true);
 document.addEventListener('pointerdown',event=>{
  if(!quick.contains(event.target))for(const item of quick.querySelectorAll('details[open]'))item.open=false;
  for(const popup of popups)if(popup.open&&!popup.contains(event.target))popup.open=false;
 });
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  const popup=popups.find(item=>item.open);
  if(!popup)return;
  event.preventDefault();
  popup.open=false;
  popup.firstElementChild.focus();
 });
 modal.addEventListener('cancel',event=>{event.preventDefault();close();});
 filters.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!mql.matches){event.stopPropagation();close();}
 });
 share.addEventListener('toggle',()=>{
  if(!share.open)return;
  more.open=false;
  share.querySelector('label input').value=[title(),update()].filter(Boolean).join(' · ').slice(0,160);
  share.querySelector('[role=status]').textContent='';
  share.querySelector('.share-fallback').hidden=true;
  share.querySelector('.share-link-fallback').hidden=true;
 });
 more.addEventListener('toggle',()=>{if(more.open)share.open=false;});
 const status=share.querySelector('[role=status]');
 for(const button of share.querySelectorAll('[data-copy]'))button.onclick=()=>{
  const format=button.dataset.copy;
  const label=format==='url'?'':share.querySelector('label input').value.trim();
  copy(link(root.location.href,snapshot()),format==='sheets'&&!label?title():label,status,format);
 };
 mobileModes.onclick=event=>{
  const mode=event.target.closest('button')?.dataset.mobileMode;
  if(!mode)return;
  mobileMode=mode;reflectMobile();workspace.scrollLeft=0;render();
 };
 mql.addEventListener('change',()=>{showWidthControl();showPanel(mode);reflectMobile();if(active)render();});
 wide.addEventListener('change',arrange);
 for(const type of ['change','input','click'])host.addEventListener(type,()=>requestAnimationFrame(update));
 new MutationObserver(update).observe(tabs,{subtree:true,attributes:true,attributeFilter:['class']});
 new MutationObserver(arrange).observe(host,{childList:true,subtree:true});
 document.body.classList.add('shareable-view');
 showPanel('');
 update();
 return {ready,update};
}
root.GPR_SHARE_VIEW={mount,link,decode,defaultPeriod,sheetsFormula};
if(typeof module!=='undefined')module.exports=root.GPR_SHARE_VIEW;
})(typeof window==='undefined'?globalThis:window);
