'use strict';
(function(root){
const fields=['rowMode','groupFilter','search','lookAhead','hideDone','includeOverdue','compact','nameWidth',
 'rangeStart','rangeEnd','periodOnly','showLinks','startReminderOnly','calendarFacts','contractorColumn','quantityColumns',
 'fCat','fStage','fType','fCon','fSearch','fSort','fCrit','showPlannedRate','showActualRate',
 'facadeRangeStart','facadeRangeEnd','facadePeriodOnly','statusDate'];
const cutFields=['a','b','changes','adjusted','comment'];
const tag='view=';
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const byId=id=>document.getElementById(id);
const read=el=>el?.type==='checkbox'?el.checked:el?.value;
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
async function copy(url,label,status){
 if(label&&navigator.clipboard?.write&&root.ClipboardItem){
  const anchor=document.createElement('a');
  anchor.textContent=label;
  anchor.href=url;
  try{
   await navigator.clipboard.write([new ClipboardItem({
    'text/plain':new Blob([url],{type:'text/plain'}),
    'text/html':new Blob([anchor.outerHTML],{type:'text/html'})
   })]);
   status.textContent='Ссылка с подписью скопирована';
   return;
  }catch{}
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
 const filters=document.createElement('dialog');
 filters.className='view-filters';
 filters.setAttribute('aria-labelledby','viewFilterTitle');
 filters.innerHTML='<header><h2 id="viewFilterTitle">Фильтры</h2><button class="btn" type="button" aria-label="Закрыть фильтры">×</button></header><div class="view-filter-content"></div><footer><button class="btn dark" type="button">Применить</button></footer>';
 host.append(filters);
 const content=filters.querySelector('.view-filter-content');
 const titlebar=host.querySelector('.titlebar'),access=host.querySelector('.accessbar');
 const navigation=document.createElement('nav');
 navigation.className='view-navigation';
 const forecast=host.querySelector('a[href="forecast.html"]');
 navigation.append(...[forecast,tabs].filter(Boolean));
 titlebar.after(navigation);
 const summary=document.createElement('div');
 summary.className='view-summary';
 summary.innerHTML='<span></span><button class="btn" type="button">Фильтры</button>';
 navigation.after(summary);
 const share=document.createElement('details');
 share.className='view-share';
 share.innerHTML='<summary class="btn dark">Поделиться</summary><div class="view-menu"><label>Подпись ссылки <input type="text" maxlength="160"></label><button class="btn" type="button" data-copy="url">Скопировать ссылку</button><button class="btn" type="button" data-copy="label">Скопировать с подписью</button><input class="share-fallback" aria-label="Ссылка на текущий вид" readonly hidden><p role="status"></p></div>';
 const more=document.createElement('details');
 more.className='view-more';
 more.innerHTML='<summary class="btn">Ещё</summary><div class="view-menu"></div>';
 const actions=more.querySelector('.view-menu');
 for(const el of titlebar.querySelectorAll(':scope > button'))actions.append(el);
 if(access)actions.append(access);
 titlebar.append(share,more);
 for(const el of titlebar.querySelectorAll(':scope > .today'))content.append(el);
 content.append(...['finishingFilters','mainFilterRow','calendarControlRow','moreControls','criticalToolbar','facadePeriodNotice','cutNotice'].map(byId).filter(Boolean));
 for(const el of host.querySelectorAll(':scope > .controls,:scope > .mock-toolbar,:scope > #ctl'))content.append(el);
 if(cuts?.panel)content.prepend(cuts.panel);
 const mobileModes=document.createElement('div');
 mobileModes.className='seg mobile-view-modes';
 mobileModes.innerHTML='<button type="button" data-mobile-mode="list">Список</button><button type="button" data-mobile-mode="gantt">Гант</button>';
 summary.before(mobileModes);
 const mql=root.matchMedia('(max-width: 760px)');
 let mobileMode='list',applied=false,active=false;
 function reflectMobile(){
  const show=!!tabs.querySelector('[data-view="gantt"].on')&&!byId('calendarFacts')?.checked;
  mobileModes.hidden=!show;
  document.body.classList.toggle('view-mobile-list',mql.matches&&show&&mobileMode==='list');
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
  const dates=cuts?.active?['a','b'].map(key=>cuts.el(key).value):[facade?'facadeRangeStart':'rangeStart',facade?'facadeRangeEnd':'rangeEnd'].map(id=>byId(id)?.value);
  const period=dates.every(Boolean)?dates.map(date=>date.slice(5).split('-').reverse().join('.')).join('–'):'';
  const display=[label,period].filter(Boolean).join(' · ');
  summary.firstElementChild.textContent=display||'Весь график';
  summary.firstElementChild.title=display;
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
 const close=()=>filters.close();
 filters.querySelector('header button').onclick=close;
 filters.querySelector('footer button').onclick=close;
 summary.querySelector('button').onclick=()=>filters.showModal();
 share.addEventListener('toggle',()=>{
  if(!share.open)return;
  more.open=false;
  share.querySelector('label input').value=[title(),update()].filter(Boolean).join(' · ').slice(0,160);
  share.querySelector('[role=status]').textContent='';
  share.querySelector('.share-fallback').hidden=true;
 });
 more.addEventListener('toggle',()=>{if(more.open)share.open=false;});
 const status=share.querySelector('[role=status]');
 for(const button of share.querySelectorAll('[data-copy]'))button.onclick=()=>{
  const text=button.dataset.copy==='label'?share.querySelector('label input').value.trim():'';
  copy(link(root.location.href,snapshot()),text,status);
 };
 mobileModes.onclick=event=>{
  const mode=event.target.closest('button')?.dataset.mobileMode;
  if(!mode)return;
  mobileMode=mode;reflectMobile();workspace.scrollLeft=0;render();
 };
 mql.addEventListener('change',()=>{reflectMobile();if(active)render();});
 for(const type of ['change','input','click'])host.addEventListener(type,()=>requestAnimationFrame(update));
 new MutationObserver(update).observe(tabs,{subtree:true,attributes:true,attributeFilter:['class']});
 document.body.classList.add('shareable-view');
 update();
 return {ready,update};
}
root.GPR_SHARE_VIEW={mount,link,decode};
if(typeof module!=='undefined')module.exports=root.GPR_SHARE_VIEW;
})(typeof window==='undefined'?globalThis:window);
