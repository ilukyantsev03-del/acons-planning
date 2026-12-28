
(function(){
const DAY=86400000;
const MON=['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
const MONF=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
const dn=s=>Math.round(Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))/DAY);
const isoOf=n=>new Date(n*DAY).toISOString().slice(0,10);
const dOf=n=>new Date(n*DAY);
const dateNumber=s=>s?dn(s):null;
const startOf=(t,r)=>t.finishOnly?null:r?.s;
const finishOf=(t,r)=>t.finishOnly?dn(t.finishOnly):r?.f;
const fmt=n=>{if(n==null)return '—';const d=dOf(n);return String(d.getUTCDate()).padStart(2,'0')+'.'+String(d.getUTCMonth()+1).padStart(2,'0')+'.'+String(d.getUTCFullYear()).slice(2)};
const now=new Date();
let TODAY=dn(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(now));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=(x,d=1)=>x==null||isNaN(x)?'—':(Math.round(x*Math.pow(10,d))/Math.pow(10,d)).toLocaleString('ru-RU');
const $=id=>document.getElementById(id);

let db=null, canWrite=false, downloads=null;
let stages={}, tasks={}, settings={projectStart:'2026-09-20',title:'График фасадных работ'}, baseline={items:{}};
let loaded={tasks:false,stages:false};
let S={}; // schedule results
const ui={group:'stage',zoom:'month',cat:'',stage:'',type:'',con:'',q:'',kpi:'',collapsed:new Set(),links:false,sel:null,crit:'project',sort:'gpr'};
let FL={}, ORD=[];let facadeView='gantt',cutState=null,cutBusy=false;
const Critical=window.GPR_CRITICAL_PATH;
const criticalToolbar=Critical.mount($('criticalToolbar'),()=>{
 ui.crit=criticalToolbar.active()?(criticalToolbar.stageMode()?'stage':'project'):'off';
 if(ui.crit==='off'&&ui.kpi==='crit')ui.kpi='';
 render();
},{stages:true,openTask:id=>openDrawer(id)});
let facadeCritical=null;
function refreshFacadeCritical(){
 const nodes=Object.values(tasks).map(t=>({
  ...t,start:S[t.id]?.s,finish:S[t.id]?.f,milestone:!!t.ms,complete:t._m.complete
 }));
 criticalToolbar.setTargets(nodes);
 const target=criticalToolbar.target(),baseDate=target?baseline.items[target]?.[1]:null;
 facadeCritical=Critical.analyse(nodes,{
  target,deadline:dateNumber(target?baseDate:settings.deadline),
  gap:(source,successor,p)=>{
   const lag=+p.lag||0;
   if(p.type==='НН')return successor.start-source.start-lag;
   if(p.type==='ОО')return successor.finish-source.finish-lag;
   if(p.type==='НО')return successor.finish-source.start-lag;
   return successor.start-source.finish-(source.ms?0:1)-lag;
  }
 });
 criticalToolbar.show(facadeCritical,!!baseDate);
}
const PX={week:26,month:6.2,year:2.3};
let T0=0,T1=0,px=6.2;

// ---------- schedule ----------
let cycles=new Set();
function facadeDates(task,by,visit,projectStart){
  const duration=Math.max(1,+task.dur||1),requested=task.cons?dn(task.cons):null;
  const fixed=task.startFixed===true&&requested!==null;
  let linkStart=null,linkFinish=null;
  for(const link of task.preds||[]){
    const predecessor=visit(link.id);
    if(!predecessor) continue;
    const lag=+link.lag||0;
    if(link.type==='ОО'||link.type==='НО'){
      const date=(link.type==='ОО'?predecessor.f:predecessor.s)+lag;
      linkFinish=Math.max(linkFinish??date,date);
    }else{
      const date=(link.type==='НН'?predecessor.s:predecessor.f+(by[link.id]?.ms?0:1))+lag;
      linkStart=Math.max(linkStart??date,date);
    }
  }
  let start=fixed?requested:Math.max(projectStart,requested??projectStart,linkStart??projectStart);
  if(!fixed&&!task.stretch&&linkFinish!==null) start=Math.max(start,linkFinish-duration+1);
  const finish=task.ms?start:task.stretch?Math.max(linkFinish??start+duration-1,start):start+duration-1;
  const conflict=fixed&&(linkStart!==null&&start<linkStart||linkFinish!==null&&finish<linkFinish);
  return conflict?{s:start,f:finish,linkConflict:true}:{s:start,f:finish};
}
function compute(){
  S={}; cycles=new Set(); ORD=[];
  const PS=dn(settings.projectStart||'2026-09-20');
  const vis=new Set();
  function calc(id){
    if(id in S) return S[id];
    const t=tasks[id]; if(t?.finishOnly){const f=dn(t.finishOnly);S[id]={s:f,f};ORD.push(id);return S[id];} if(!t||(!t.ms&&!(t.dur>0)&&!t.stretch)||(t.ms&&!t.cons&&!(t.preds||[]).length)){S[id]=null;return null}
    if(vis.has(id)){cycles.add(id);return null}
    vis.add(id);
    S[id]=facadeDates(t,tasks,calc,PS);
    vis.delete(id); ORD.push(id); return S[id];
  }
  for(const id in tasks) calc(id);
  // metrics
  for(const id in tasks){
    const t=tasks[id], r=S[id];
    const facts=t.facts||{}; let fsum=0; for(const k in facts)if(k<=isoOf(TODAY))fsum+=+facts[k]||0;
    const done=(+t.open||0)+fsum;
    const vol=+t.vol||0;
    const manual=t.progressMode==='percent',pct=t.status==='completed'?1:t.factProgressOpening&&isoOf(TODAY)<t.factProgressOpening.from?t.factProgressOpening.percent/100:manual?Math.max(0,Math.min(1,(+t.manualPercent||0)/100)):vol?Math.min(1,done/vol):(t.closed?1:Math.max(0,Math.min(1,(+t.openingPercent||0)/100)));
    const complete=t.status==='completed'||(t.factProgressOpening&&isoOf(TODAY)<t.factProgressOpening.from?pct>=1:manual?pct>=1:vol?done>=vol-1e-9:!!t.closed);
    let plan=null, st='nodate';
    if(r){
      plan=vol&&t.dur>0?vol*Math.max(0,Math.min(1,(TODAY-r.s+1)/t.dur)):null;
      if(complete) st='done';
      else if(r.f<TODAY) st='over';
      else if(r.s>TODAY) st='future';
      else if(vol&&done<plan-Math.max(vol*0.05,0.5)) st='late';
      else st='run';
    } else if(complete) st='done';
    const b=baseline.items&&baseline.items[id];
    t._m={done,fsum,vol,manual,pct,complete,plan,st,bs:dateNumber(b?.[0]),bf:dateNumber(b?.[1])};
  }
  cpm();
}
// критический путь: обратный проход, резерв = позднее окончание − раннее окончание
function cpm(){
  FL={};
  const mode=ui.crit==='stage'?'stage':'project';
  const ids=ORD.filter(i=>S[i]); if(!ids.length) return;
  let end=-1e9; const stEnd={};
  for(const i of ids){end=Math.max(end,S[i].f);const g=tasks[i].stage;stEnd[g]=Math.max(stEnd[g]??-1e9,S[i].f)}
  const projEnd=settings.deadline?dn(settings.deadline):end;
  const succ={}; ids.forEach(i=>succ[i]=[]);
  for(const i of ids) for(const p of (tasks[i].preds||[])) if(succ[p.id]) succ[p.id].push([i,p]);
  const LF={};
  for(let k=ids.length-1;k>=0;k--){
    const i=ids[k], r=S[i], d=r.f-r.s+1;
    let lf=mode==='stage'?stEnd[tasks[i].stage]:projEnd;
    for(const [x,p] of succ[i]){
      const rx=S[x], LFx=LF[x], LSx=LFx-(rx.f-rx.s), lag=+p.lag||0;
      const v=p.type==='НН'?LSx-lag+d-1:p.type==='ОО'?LFx-lag:p.type==='НО'?LFx-lag+d-1:LSx-(tasks[i].ms?0:1)-lag;
      if(v<lf) lf=v;
    }
    LF[i]=lf; FL[i]=lf-r.f;
  }
}
const isCrit=t=>ui.crit!=='stage'&&facadeCritical?facadeCritical.critical.has(t.id):FL[t.id]!=null&&FL[t.id]<=0&&!t._m.complete;
function wouldCycle(tid,pid){
  const seen=new Set();const st=[pid];
  while(st.length){const x=st.pop();if(x===tid)return true;if(seen.has(x))continue;seen.add(x);
    for(const p of (tasks[x]?.preds||[])) st.push(p.id);}
  return false;
}

// ---------- filtering ----------
function stageOf(t){return stages[t.stage]}
function stOrder(t){return stageOf(t)?.order??999}
const W=window.GPR_WORKSPACE;
const StartConfirmation=window.GPR_START_CONFIRMATION;
const validFacadeDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&+s.slice(0,4)>=1900&&+s.slice(0,4)<=2200;
function facadePeriod(){
  const a=$('facadeRangeStart').value,b=$('facadeRangeEnd').value;
  return validFacadeDate(a)&&validFacadeDate(b)&&a<=b&&dn(b)-dn(a)<730?{start:dn(a),finish:dn(b)}:null;
}
function inFacadePeriod(r){
  const p=facadePeriod();
  return !$('facadePeriodOnly').checked||!p||!!r&&r.s<=p.finish&&r.f>=p.start;
}
function facadeScope(ignoreKpi,dates,complete){
 const horizon=complete?0:+$('lookAhead').value;
 const picker=window.GPR_TASK_PICKER,match=picker.workSearch(ui.q,()=>picker.catalog(Object.values(tasks)).numbers,
  t=>[t.name,t.contractor,t.filterStageLabel||stageOf(t)?.name]);
 const day=dn($('cutDate').value||isoOf(TODAY));
 return t=>{
  const r=dates(t);
  if(!complete&&!inFacadePeriod(r))return false;
  if(!match(t))return false;
  if(horizon&&(!r||!(r.s<=day+horizon-1&&r.f>=day)&&!($('includeOverdue').checked&&!t._m?.complete&&r.f<day)))return false;
  return complete||ignoreKpi||!ui.kpi||kpiTest(ui.kpi,t,r);
 };
}
function filtered(ignoreKpi,dates=S,complete=false){
 const scope=facadeScope(ignoreKpi,t=>dates[t.id],complete);
 return Object.values(tasks).filter(t=>W.accepts(t)&&scope(t)&&(!ui.cat||t.cat===ui.cat)&&(!ui.stage||t.stage===ui.stage)&&(!ui.type||t.type===ui.type)&&(!ui.con||(ui.con==='__none'?!t.contractor:t.contractor===ui.con)));
}
const KPIS=[
  ['crit','Критический путь','k-crit'],['run','Идёт сейчас','k-run'],['late','Отстаёт от плана','k-late'],['over','Срок прошёл, не закрыто','k-over'],
  ['soon','Старт в ближайшие 14 дней','k-soon'],['nocon','Без подрядчика','k-nocon'],['nodate','Без сроков','k-nodate'],['done','Выполнено','k-done'],['all','Всего в выборке','k-all']];
function kpiTest(k,t,r=S[t.id]){
  const m=t._m;
  switch(k){
    case 'crit': return t.filterCritical??isCrit(t);
    case 'run': return r&&!m.complete&&r.s<=TODAY&&r.f>=TODAY;
    case 'late': return m.st==='late';
    case 'over': return m.st==='over';
    case 'soon': return r&&r.s>TODAY&&r.s<=TODAY+14;
    case 'nocon': return !t.contractor;
    case 'nodate': return !r;
    case 'done': return m.complete;
    default: return true;
  }
}
function renderKpis(){
  const base=filtered(true);
  $('kpis').innerHTML=KPIS.map(([k,l,c])=>{
    const n=base.filter(t=>kpiTest(k,t)).length;
    const on=(ui.kpi===k)||(k==='all'&&!ui.kpi);
    return `<button class="kpi ${c}${on?' on':''}" data-k="${k}"><b>${n}</b><span>${l}</span></button>`;
  }).join('');
}
const facadeCategories=[['facade','Только фасад'],['glass','Только светопрозрачные'],['prep','Леса и подготовка'],['other','Смежные работы и вехи']];
function renderFilters(cutRows){
 const rows=cutRows||Object.values(tasks),distinct=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
 const labels=new Map(Object.values(stages).sort((a,b)=>a.order-b.order).map(s=>[s.id,s.short||s.name]));
 for(const t of rows)if(t.stage&&!labels.has(t.stage))labels.set(t.stage,t.filterStageLabel||t.stage);
 const selects=[
  ['cat','fCat','Все работы',facadeCategories,t=>t.cat,0],
  ['stage','fStage','Все этапы',[...labels],t=>t.stage,1],
  ['type','fType','Все виды работ',distinct(rows.map(t=>t.type)).map(v=>[v,v]),t=>t.type],
  ['con','fCon','Все подрядчики',[['__none','Без подрядчика'],...distinct(rows.map(t=>t.contractor)).map(v=>[v,v])],t=>t.contractor||'__none']
 ].map(([key,id,allLabel,items,valueOf,level])=>({
  key:id,select:$(id),allLabel,items:items.map(([value,label])=>({value,label})),valueOf,level,
  selected:ui[key],setValue:value=>{ui[key]=value;}
 }));
 const dates=cutRows?t=>t.start&&t.finish?{s:dn(t.start),f:dn(t.finish)}:null:t=>S[t.id];
 W.refreshFilters(rows,{selects,visible:facadeScope(false,dates,false)});
}

// ---------- gantt ----------
function range(){
  const p=facadePeriod();if(p){T0=p.start;T1=p.finish;return;}
  if($('lookAhead').value){T0=dn($('cutDate').value||isoOf(TODAY))-1;T1=T0+28;return;}
  let mn=dn(settings.projectStart||'2026-09-20'),mx=mn+200;
  for(const id in S){const r=S[id];if(!r)continue;mn=Math.min(mn,r.s);mx=Math.max(mx,r.f)}
  for(const id in tasks){const m=tasks[id]._m;if(m&&m.bf!=null)mx=Math.max(mx,m.bf)}
  if(settings.deadline) mx=Math.max(mx,dn(settings.deadline));
  mx=Math.max(mx,TODAY+30);
  const a=dOf(mn-7), b=dOf(mx+21);
  T0=Math.round(Date.UTC(a.getUTCFullYear(),a.getUTCMonth(),1)/DAY);
  T1=Math.round(Date.UTC(b.getUTCFullYear(),b.getUTCMonth()+1,1)/DAY)-1;
  const start=$('facadeRangeStart').value;if(/^\d{4}-\d{2}-\d{2}$/.test(start)&&!$('facadeRangeEnd').value){T0=dn(start);T1=Math.max(T1,T0+1);}
}
const X=n=>(n-T0)*px;
function sortTasks(arr,dates=S,stageMap=stages){
  const stageOrder=t=>stageMap[t.stage]?.order??999;
  if(ui.sort==='gpr') return arr.sort((a,b)=>stageOrder(a)-stageOrder(b)||(a.order||0)-(b.order||0)||(a.num||0)-(b.num||0));
  return arr.sort((a,b)=>{
    const ra=dates[a.id],rb=dates[b.id];
    if(!!ra!==!!rb) return ra?-1:1;
    if(ra&&rb&&ra.s!==rb.s) return ra.s-rb.s;
    if(stageOrder(a)!==stageOrder(b)) return stageOrder(a)-stageOrder(b);
    return (a.order||0)-(b.order||0);
  });
}
function groups(list,dates=S,stageMap=stages){
  if(ui.group==='none') return [{key:'',label:null,items:sortTasks(list,dates,stageMap)}];
  const map=new Map();
  for(const t of list){
    let k,l,o;
    if(ui.group==='stage'){const s=stageMap[t.stage];k=t.stage;l=s?s.name:'Без этапа';o=s?s.order:999;var gn=s&&s.note}
    else if(ui.group==='type'){k=t.type||'Прочее';l=k;o=0}
    else {k=t.contractor||'';l=t.contractor||'Без подрядчика';o=t.contractor?0:-1}
    if(!map.has(k)) map.set(k,{key:k,label:l,o,items:[],note:ui.group==='stage'?gn:''});
    map.get(k).items.push(t);
  }
  const full=new Map;for(const t of Object.values(tasks)){const k=ui.group==='stage'?t.stage:ui.group==='type'?(t.type||'Прочее'):(t.contractor||'');if(!full.has(k))full.set(k,{sum:0,count:0});const v=full.get(k);v.sum+=(t._m?.pct||0)*100;v.count++;}const gs=[...map.values()];for(const g of gs){const v=full.get(g.key);g.percent=v?v.sum/v.count:0;}
  gs.forEach(g=>{sortTasks(g.items,dates,stageMap);const ss=g.items.map(t=>dates[t.id]).filter(Boolean);g.s=ss.length?Math.min(...ss.map(r=>r.s)):null;g.f=ss.length?Math.max(...ss.map(r=>r.f)):null});
  gs.sort((a,b)=>ui.group==='stage'?a.o-b.o:ui.group==='contractor'?(a.o-b.o||a.label.localeCompare(b.label,'ru')):((a.s??1e9)-(b.s??1e9)));
  return gs;
}
function pctClass(t){const st=t._m.st;return st==='done'?'ok':st==='over'?'bad':st==='late'?'warn':''}
function facadeTaskStatus(t){return window.GPR_CUTS.taskStatus({after:{...t,progress:t._m?.pct!=null?t._m.pct*100:undefined}},isoOf(TODAY));}
function facadeStatusCell(t){const st=facadeTaskStatus(t);return `<span class="task-status task-status-${st.kind}">${canWrite?`<select class="statusin" data-id="${esc(t.id)}" aria-label="Статус работы ${esc(t.name)}" title="Статус этой работы">${window.GPR_CUTS.statusOptions({...t,progress:t._m?.pct!=null?t._m.pct*100:undefined},isoOf(TODAY))}</select>`:esc(st.label)}</span>`;}
function subtitle(t){
  const parts=[];
  if(ui.group!=='stage') parts.push(stageOf(t)?.short||'');
  if(t.section) parts.push(t.section);
  if(ui.group!=='type') parts.push(t.type);
  if(ui.group!=='contractor'&&t.contractor) parts.push(t.contractor);
  const r=S[t.id]; if(r&&innerWidth<=760) parts.push(t.finishOnly?'Завершено '+fmt(r.f):fmt(r.s)+'–'+fmt(r.f));
  return parts.filter(Boolean).join(', ');
}
let visibleIds=[];
const openedFacadeFloors=new Set();
function facadeFloorRows(task,range,timelineWidth){
 if(!range||!task.floorDetails?.length||!openedFacadeFloors.has(task.id))return '';
 return task.floorDetails.map(floor=>{
  const start=range.s+floor.offsetStart,finish=range.s+floor.offsetFinish;
  const details=[floor.axes,floor.dxf,nf(floor.volume,3)+' пог. м'];
  if(floor.shortSpans)details.push('Пролёты < 4 м: '+floor.shortSpans);
  return `<div class="row facade-floor-row" data-facade-floor-owner="${esc(task.id)}"><div class="lab"><div class="t"><div class="n">Этаж ${esc(floor.floor)} <span class="facade-floor-dates">${fmt(start)} — ${fmt(finish)} · ${esc(floor.workDays)} раб. дн.</span></div><div class="s" title="${esc(details.join(' · '))}">${esc(details.join(' · '))}</div></div></div><div class="trk" style="width:${timelineWidth}px"><span class="facade-floor-bar" style="left:${X(start)}px;width:${Math.max((finish-start+1)*px,3)}px"></span></div></div>`;
 }).join('');
}
function facadeDateCells(start,finish,baseStart,baseFinish){
 const delta=finish==null||baseFinish==null?null:finish-baseFinish;
 const range=(from,to)=>from==null&&to==null?'—':fmt(from)+' — '+fmt(to);
 return `<span class="facade-date-stack">
  <span class="date-current"><b>Текущий</b><span>${range(start,finish)}</span></span>
  <span class="date-base"><b>База</b><span>${range(baseStart,baseFinish)}</span></span>
 </span><span class="facade-date-shift ${delta>0?'late':delta<0?'early':''}">${delta==null?'—':(delta>0?'+':'')+delta+' дн.'}</span>`;
}
function facadeReserveCell(task,critical){
 if(ui.crit==='off')return '';
 const reserve=FL[task.id];
 const stageReserve=ui.crit==='stage'&&reserve!=null;
 const deadlineDelay=critical&&!criticalToolbar.target()&&reserve<0;
 const label=stageReserve||deadlineDelay?reserve+' дн.':Critical.reserveLabel(facadeCritical.reserve.get(task.id));
 const title=deadlineDelay?' title="Отрицательный резерв к сроку сдачи"':'';
 return `<span class="critical-reserve${critical?' is-critical':''}"${title}>${esc(label)}</span>`;
}
function facadeStartReminder(task,range,day){
 return StartConfirmation.needed(task,range?isoOf(range.s):'',day,facadeTaskStatus(task).kind,(task._m?.pct||0)*100);
}
function render(){
  if(!loaded.tasks||!loaded.stages) return;
  updateRateColumns();
  const workspace=window.GPR_WORKSPACE;
  compute();
  $('criticalToolbar').hidden=facadeView==='cut'||workspace.facts();
  $('startReminderFilter').hidden=facadeView!=='gantt'||workspace.facts();
  refreshFacadeCritical();
  if(facadeView==='cut'){cuts.render();renderKpis();return;}
  renderFilters();renderKpis();renderSelectionMetrics();
  if(workspace.facts()){
    range();
    const rows=filtered(false).map(t=>{
      const start=startOf(t,S[t.id]),finish=finishOf(t,S[t.id]);
      return {...t,start:start==null?null:isoOf(start),finish:finish==null?null:isoOf(finish),
        context:subtitle(t),percentLabel:nf(t._m.pct*100)+'%'};
    });
    const ahead=Number($('lookAhead').value),cutDate=$('cutDate').value;
    workspace.calendar($('gwrap'),rows,ahead?cutDate:isoOf(T0),ahead?isoOf(dn(cutDate)+ahead-1):isoOf(T1),canWrite,saveCalendarFact);
    return;
  }
  $('ttl').textContent=settings.title||'График фасадных работ';
  range();holidays.update();px=PX[ui.zoom];
  const W=(T1-T0+1)*px;
  const reminderDay=StartConfirmation.today(),onlyReminders=$('startReminderOnly').checked;
  const list=filtered(false).filter(t=>!onlyReminders||facadeStartReminder(t,S[t.id],reminderDay));
  const facadeNumbers=new Map(window.GPR_REPORT.dependencyRows(Object.values(tasks),Object.values(tasks)).map(t=>[t.id,t.reportNumber]));
  const gs=groups(list);
  // header
  let mh='',dh='';
  for(let d=T0;d<=T1;){
    const dt=dOf(d), y=dt.getUTCFullYear(), m=dt.getUTCMonth();
    const end=Math.round(Date.UTC(y,m+1,1)/DAY);
    const w=(Math.min(end,T1+1)-d)*px;
    const label=ui.zoom==='year'?MON[m]+(m===0?' '+y:''):(ui.zoom==='week'?MONF[m]+' '+y:MON[m]+' '+y);
    mh+=`<div class="mcell" style="left:${X(d)}px;width:${w}px">${w>24?label:''}</div>`;
    d=end;
  }
  if(ui.zoom==='week'){
    for(let d=T0;d<=T1;d++){const wd=dOf(d).getUTCDay();dh+=`<div class="dcell${wd===0?' sunday-date':''}${d===TODAY?' calendar-date-current':''}" style="left:${X(d)}px;width:${px}px">${dOf(d).getUTCDate()}<small>${['вс','пн','вт','ср','чт','пт','сб'][dOf(d).getUTCDay()]}</small></div>`}
  } else if(ui.zoom==='month'){
    for(let d=T0;d<=T1;d++){if(dOf(d).getUTCDay()===1)dh+=`<div class="dcell" style="left:${X(d)}px;width:${7*px}px;text-align:left;padding-left:3px">${dOf(d).getUTCDate()}<small>${['вс','пн','вт','ср','чт','пт','сб'][dOf(d).getUTCDay()]}</small></div>`}
  }
  // load strip
  const byType={};
  for(const t of list){const r=S[t.id];if(!r||t._m.complete)continue;const a=byType[t.type]||(byType[t.type]=new Array(T1-T0+1).fill(0));for(let d=Math.max(r.s,T0);d<=Math.min(r.f,T1);d++)a[d-T0]++}
  const cnt=new Array(T1-T0+1).fill(0), who=new Array(T1-T0+1).fill('');
  for(const k in byType){const a=byType[k];for(let d=0;d<a.length;d++){if(a[d]>=2)who[d]+=(who[d]?', ':'')+k+' ×'+a[d];if(a[d]>cnt[d])cnt[d]=a[d]}}
  const lvOf=c=>c>=3?3:c>=2?2:0;
  let ld='';let i=0;
  while(i<cnt.length){const lv=lvOf(cnt[i]);let j=i;while(j<cnt.length&&lvOf(cnt[j])===lv&&who[j]===who[i])j++;
    if(lv>0)ld+=`<div class="lseg" style="left:${i*px}px;width:${(j-i)*px}px;background:var(--l${lv})" title="${fmt(T0+i)}–${fmt(T0+j-1)}: ${esc(who[i])}"></div>`;i=j}
  // body
  const showContractor=window.GPR_WORKSPACE.showContractor();
  let body=''; visibleIds=[];
  for(const g of gs){
    if(g.label!==null){
      const closed=!onlyReminders&&ui.collapsed.has(g.key);
      const done=g.items.filter(t=>t._m.complete).length,b=facadePrintBase(g.items);
      const stageGroup=ui.group==='stage';
      const title=esc(g.label), tooltip=title+(g.note?'\nПримечание: '+esc(g.note):'');
      const add=canWrite?`<button type="button" class="entry-add entry-add-group" data-entry-facade="${esc(g.key)}" data-entry-kind="${esc(ui.group)}" aria-label="Добавить работу в раздел">+ Работа</button>`:'';
      const stats=`<span class="cnt">${g.items.length} работ, выполнено ${done}${g.note?', есть примечание':''}</span>`;
      const heading=stageGroup
        ?`<div class="facade-stage-heading" title="${tooltip}"><span class="facade-stage-title">${title}</span><span class="facade-stage-tools">${add}${stats}</span></div>`
        :`<div class="n" title="${tooltip}"><span class="entry-group-label">${title}</span> ${add}${stats}</div>`;
      body+=`<div class="row grp${stageGroup?' stage-group':''}${closed?' closed':''}" data-g="${esc(g.key)}"><div class="lab"><span class="facade-work-number"></span><span class="caret">▾</span><div class="t">${heading}</div><span class="p" title="Средняя готовность работ группы">${nf(g.percent,1)}%</span><span class="task-status"></span>${showContractor?'<span class="contractor-column"></span>':''}<span class="cr planned-rate"></span><span class="cr fact-rate"></span><span class="cn">${g.s!=null?g.f-g.s+1:''}</span>${facadeDateCells(g.s,g.f,dateNumber(b.baseStart),dateNumber(b.baseFinish))}${ui.crit!=='off'?'<span class="critical-reserve"></span>':''}${window.GPR_WORKSPACE.quantity()?'<span class="quantity-facade"></span>':''}</div><div class="trk" style="width:${W}px">${g.s!=null?`<div class="gbar" style="left:${X(g.s)}px;width:${(g.f-g.s+1)*px}px"></div>`:''}</div></div>`;
      if(closed) continue;
    }
    for(const t of g.items){
      const r=S[t.id], m=t._m, reminder=facadeStartReminder(t,r,reminderDay);
      visibleIds.push(t.id);
      const pc=nf(window.GPR_CUTS.displayProgress(m.pct*100))+'%';
      const floorToggle=r&&t.floorDetails?.length
        ?`<button type="button" class="facade-floor-toggle" data-facade-floors="${esc(t.id)}" aria-expanded="${openedFacadeFloors.has(t.id)}">${openedFacadeFloors.has(t.id)?'▾':'▸'} По этажам (${t.floorDetails.length})</button>`:'';

      const readiness=canWrite
        ?`<label class="p ${pctClass(t)}"><input class="percentin" type="number" min="0" max="100" step="0.1" data-id="${t.id}" value="${window.GPR_CUTS.displayProgress(m.pct*100)}" aria-label="Готовность, %"></label>`
        :`<span class="p ${pctClass(t)}">${pc}</span>`;
      let tr='';
      const crit=ui.crit!=='off'&&isCrit(t);
      if(r&&t.ms){
        tr+=`<div class="ms${crit?' crit':''}" data-id="${t.id}" style="left:${X(r.s)+px/2-6.5}px" title="${esc(t.name)}"></div>`;
      } else if(r&&!t.finishOnly){
        const cls=['bar',crit?'crit':'',t.cat==='glass'?'gla':t.cat==='prep'?'pre':t.cat==='other'?'oth':'',m.st==='over'?'over':'',m.st==='late'?'late':'',cycles.has(t.id)?'cyc':'',ui.sel===t.id?'sel':'',canWrite?'':'ro'].filter(Boolean).join(' ');
        tr+=`<div class="${cls}" data-id="${t.id}" style="left:${X(r.s)}px;width:${Math.max((r.f-r.s+1)*px,3)}px"><div class="dn" style="width:${m.pct*100}%"></div><div class="rz"></div></div>`;
      } else if(!t.finishOnly) tr+=`<div class="nodate" style="left:${X(TODAY)+8}px">сроки не заданы</div>`;
      if(m.bs!=null) tr+=`<div class="bl" style="left:${X(m.bs)}px;width:${(m.bf-m.bs+1)*px}px"></div>`;
      body+=`<div class="row${ui.sel===t.id?' sel':''}${reminder?' start-confirmation-row':''}" data-id="${t.id}"><div class="lab"><span class="facade-work-number" title="Номер работы как в печати">${window.GPR_TASK_BATCH.number(t,t.num??facadeNumbers.get(t.id)??'',canWrite)}</span><div class="t"><div class="n" title="${esc(t.name)}">${esc(t.name)}${canWrite?`<button type="button" class="entry-add entry-add-row" data-entry-after="${esc(t.id)}" aria-label="Добавить работу после текущей" title="Добавить работу после этой">+</button>`:''}</div><div class="s">${floorToggle} ${esc(subtitle(t))}</div></div>${reminder?StartConfirmation.button(t,canWrite,esc):''}${readiness}${facadeStatusCell(t)}${showContractor?`<span class="contractor-column">${window.GPR_WORKSPACE.contractorValue(t,canWrite)}</span>`:''}<span class="cr planned-rate">${t.vol?(canWrite?`<input class="ratein${t.rateExp>0?' set':''}" type="number" step="any" min="0" data-id="${t.id}" value="${t.rateExp??''}" placeholder="" aria-label="Расчётная выработка" title="${rateFact(t)!=null?'По факту сейчас: '+nf(rateFact(t),1)+' '+esc(rateUnit(t))+'. ':''}Введите свою выработку, ${esc(rateUnit(t))}">`:(t.rateExp>0?nf(t.rateExp,1):'—')):''}</span><span class="cr fact-rate" title="Средний темп по дневным записям, от первой записи до выбранной даты. Ранее выполненный объём не включён.">${rateFact(t)!=null?nf(rateFact(t),1):'—'}<small class="rate-unit">${!t.ms&&t.vol?esc(rateUnit(t)):''}</small></span><span class="cn">${canWrite&&!t.stretch&&!t.ms&&!t.finishOnly?`<input class="durin" type="number" min="1" data-id="${t.id}" value="${t.dur??''}" aria-label="Длительность, дней" title="Длительность, календарных дней — измените и нажмите Enter">`:(r&&!t.finishOnly?(r.f-r.s+1):'—')}</span>${facadeDateCells(startOf(t,r),finishOf(t,r),m.bs,m.bf)}${facadeReserveCell(t,crit)}${window.GPR_WORKSPACE.quantity()?`<span class="quantity-facade">${nf(m.done,1)} / ${t.vol??'—'} ${esc(t.unit)}</span>`:''}</div><div class="trk" style="width:${W}px">${tr}</div></div>`;
      body+=facadeFloorRows(t,r,W);
    }
  }
  // overlays
  let ov='';
  for(let d=T0;d<=T1;){const dt=dOf(d);const end=Math.round(Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth()+1,1)/DAY);ov+=`<div class="gridl m" style="left:${X(d)}px"></div>`;d=end}
  for(let d=T0;d<=T1;d++){if(dOf(d).getUTCDay()===0)ov+=`<div class="wkend sunday-band" style="left:${X(d)}px;width:${px}px"></div>`}
  if(TODAY>=T0&&TODAY<=T1) ov+=`<div class="tline" style="left:${X(TODAY)+px/2-1}px"></div>`;
  if(settings.deadline){const dd=dn(settings.deadline);if(dd>=T0&&dd<=T1) ov+=`<div class="dline" style="left:${X(dd+1)}px" title="Срок сдачи ${fmt(dd)}"></div>`}
  const gw=$('gwrap'); const sl=gw.scrollLeft, stp=gw.scrollTop;
  const empty=!list.length?`<div class="empty">${Object.keys(tasks).length?'Под фильтр не попала ни одна работа. Сбросьте фильтры, чтобы увидеть весь график.':'В графике пока нет работ.'+(canWrite?' Нажмите «+ Работа», чтобы добавить первую.':'')}</div>`:'';
  gw.innerHTML=`<div class="ginner" style="width:calc(var(--lw) + ${W}px)">
    <div class="ghead"><div class="corner"><div class="chead"><span class="facade-work-number">№</span><span class="t">${list.length} работ</span><span class="p">Готовность</span><span class="task-status">Статус</span>${showContractor?'<span class="contractor-column">Подрядчик</span>':''}<span class="cr planned-rate" title="Расчётная выработка из файла, ед. в день">Расчётная<br>выработка</span><span class="cr fact-rate" title="Выработка фактическая по дневным записям">Фактическая</span><span class="cn">Дн.</span><span class="facade-date-stack">Текущие сроки / база</span><span class="facade-date-shift">Сдвиг</span>${ui.crit!=='off'?'<span class="critical-reserve">Резерв пути</span>':''}${window.GPR_WORKSPACE.quantity()?'<span class="quantity-facade">Выполнено / объём</span>':''}</div></div><div class="scale" style="width:${W}px"><div class="mrow">${mh}</div>${dh?`<div class="drow">${dh}</div>`:''}<div class="load">${ld}</div>${TODAY>=T0&&TODAY<=T1?`<div class="tline" style="left:${X(TODAY)+px/2-1}px"></div>`:''}</div></div>
    <div class="gbody" id="gbody">${body}<div id="ovl" style="position:absolute;top:0;bottom:0;left:var(--lw);width:${W}px;pointer-events:none;z-index:1">${ov}</div><svg class="links" id="links" style="left:var(--lw);height:100%" width="${W}"></svg></div>${empty}</div>`;
  gw.scrollLeft=sl; gw.scrollTop=stp; inlineEdits.paint();
  drawLinks();
  if(!render._scrolled&&list.length){render._scrolled=1;requestAnimationFrame(scrollToday)}
  $('showLinks').checked=ui.links;
  $('bCollapse').textContent=ui.collapsed.size?'Развернуть все':'Свернуть все';
  if(ui.sel&&$('drawer').classList.contains('open')) refreshDrawerStats();
}
function drawLinks(){
  const svg=$('links'); if(!svg) return;
  let out='<defs><marker id="ar" viewBox="0 0 6 6" refX="6" refY="3" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L6,3L0,6z" class="arrowhead" fill="context-stroke" stroke="none"/></marker></defs>';
  const origin=svg.getBoundingClientRect(),boxes=new Map;
  for(const bar of $('gbody').querySelectorAll('.trk > .bar,.trk > .ms')){
    const r=S[bar.dataset.id];
    boxes.set(bar.dataset.id,{...window.GPR_LINKS.box(bar.getBoundingClientRect(),origin),startDay:r.s,finishDay:r.f});
  }
  for(const id of visibleIds){
    const t=tasks[id], targetBox=boxes.get(id); if(!targetBox) continue;
    for(const p of (t.preds||[])){
      const sourceBox=boxes.get(p.id);if(!sourceBox)continue;
      const hl=ui.sel&&(ui.sel===id||ui.sel===p.id);
      const cr=ui.crit!=='off'&&(ui.crit==='stage'?isCrit(t)&&isCrit(tasks[p.id]):facadeCritical?.links.has(Critical.edgeKey(p.id,id,p)));
      if(!ui.links&&!hl&&!cr) continue;
      const link=window.GPR_LINKS.route(sourceBox,targetBox,p.type,+p.lag||0,{width:origin.width});
      const source=link.reversed?t:tasks[p.id], target=link.reversed?tasks[p.id]:t;
      const title=`${source.name} → ${target.name} · ${link.type}${p.lag?' · лаг '+p.lag+' дн.':''}${link.reversed?' · обратная запись, показано по ходу событий':''}`;
      out+=`<path class="dependency ${cr?'critical-driving':hl?'hl':''}" data-from="${esc(source.id)}" data-to="${esc(target.id)}" data-type="${link.type}" data-reversed="${link.reversed}" d="${link.d}" marker-end="url(#ar)"><title>${esc(title)}</title></path>`;
    }
  }
  svg.innerHTML=out;
}

// ---------- tooltip ----------
const tip=$('tip');
function showTip(e,id){
  const t=tasks[id],r=S[id],m=t._m;
  const stl={done:'выполнено',over:'срок прошёл, не закрыто',late:'отстаёт от плана',run:'идёт',future:'не начато',nodate:'без сроков'}[m.st];
  tip.innerHTML=`<b>#${t.num} ${esc(t.name)}</b><br>${esc(stageOf(t)?.short||'')}${t.contractor?', '+esc(t.contractor):''}<br>${t.finishOnly?'Завершено '+fmt(dn(t.finishOnly)):r?fmt(r.s)+' – '+fmt(r.f)+', '+(r.f-r.s+1)+' дн.':'сроки не заданы'}<br>`+
   (m.manual?`Готовность задана вручную: ${nf(m.pct*100)}%<br>`:'')+(m.vol?`Учтённый объём: выполнено ${nf(m.done)} из ${nf(m.vol)} ${esc(t.unit)} (${Math.round(m.pct*100)}%)<br>План на ${fmt(TODAY)}: ${nf(m.plan)}<br>`:'')+
   (m.bf!=null&&r?`Сдвиг к базовому плану: ${r.f-m.bf>0?'+':''}${r.f-m.bf} дн.<br>`:'')+(ui.crit==='stage'&&FL[id]!=null?`Резерв этапа: ${FL[id]} дн.<br>`:facadeCritical?.reserve.has(id)?`Резерв пути: ${esc(Critical.reserveLabel(facadeCritical.reserve.get(id)))}<br>`:'')+`Статус: ${stl}`+(t.note?`<br><i>${esc(t.note.slice(0,160))}</i>`:'');
  tip.style.display='block'; moveTip(e);
}
function moveTip(e){const w=tip.offsetWidth,h=tip.offsetHeight;let x=e.clientX+14,y=e.clientY+14;if(x+w>innerWidth-8)x=e.clientX-w-14;if(y+h>innerHeight-8)y=e.clientY-h-14;tip.style.left=x+'px';tip.style.top=y+'px'}
function hideTip(){tip.style.display='none'}

// ---------- events on gantt ----------
const gw=$('gwrap');
gw.addEventListener('click',e=>{
 const floors=e.target.closest('[data-facade-floors]');
 if(floors){
  const id=floors.dataset.facadeFloors;
  if(openedFacadeFloors.has(id))openedFacadeFloors.delete(id);
  else openedFacadeFloors.add(id);
  render();
  gw.querySelector(`[data-facade-floors="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
  return;
 }
 if(e.target.closest('[data-batch-task]'))return;
  if(e.target.closest('[data-entry-facade],[data-entry-after]'))return;const g=e.target.closest('.row.grp,.cut-group');
  if(g){const k=g.dataset.g;ui.collapsed.has(k)?ui.collapsed.delete(k):ui.collapsed.add(k);render();return}
  if(e.target.closest('input,select,button')) return;
  const msd=e.target.closest('.ms'); if(msd){openDrawer(msd.dataset.id);return}
  const name=e.target.closest('.row[data-id] .lab .t');
  if(name)openDrawer(name.closest('.row').dataset.id);
});
gw.addEventListener('mouseover',e=>{const b=e.target.closest('.bar,.ms');if(b&&!drag)showTip(e,b.dataset.id)});
gw.addEventListener('mousemove',e=>{if(tip.style.display==='block')moveTip(e)});
gw.addEventListener('mouseout',e=>{if(e.target.closest('.bar,.ms'))hideTip()});
const inlineEdits=new window.GPR_INLINE_EDITS(gw,{
 identify:input=>input.dataset?.contractor?{id:input.dataset.contractor,field:'contractor'}:input.matches?.('input.durin,input.percentin,select.statusin')?{id:input.dataset.id,field:input.classList.contains('statusin')?'status':input.classList.contains('durin')?'duration':'percent'}:null,
 read:({id,field})=>field==='contractor'?tasks[id]?.contractor||'':field==='status'?tasks[id]?.status||'':field==='duration'?tasks[id]?.dur:tasks[id]?window.GPR_CUTS.displayProgress((tasks[id]._m?.pct||0)*100):'',
 save:async ({id,field},value)=>{
  if(!canWrite||!tasks[id])throw Error('Работа недоступна для редактирования.');
  if(dirty)throw Error('Сначала сохраните карточку.');
  const task=clone(tasks[id]),n=Number(value);
  if(field==='contractor'){
   task.contractor=value.trim();
  }else if(field==='status'){
   window.GPR_CUTS.setTaskStatus(task,value,(tasks[id]._m?.pct||0)*100);
  }else if(field==='duration'){
   if(!Number.isInteger(n)||n<1)throw Error('Введите целое число дней от 1.');
   if(n===task.dur)return;
   task.dur=n;
  }else{
   if(!Number.isFinite(n)||n<0||n>100)throw Error('Введите процент от 0 до 100.');
   window.GPR_CUTS.setManualProgress(task,n);
  }
  $('saveStatus').textContent='Сохранение…';
  try{
   await saveFacadeTaskWithUndo(id,task);
   useData(store.snapshot());
   compute();
   cuts.cache.clear();
   $('saveStatus').textContent='Сохранено';
  }catch(e){$('saveStatus').textContent='Изменения не сохранены';throw e;}
 },
 render
});
gw.addEventListener('keydown',e=>{if(e.target.matches?.('.ratein')&&e.key==='Enter')e.target.blur();});
gw.addEventListener('change',e=>{
  const inp=e.target.closest('.ratein'); if(!inp||!canWrite) return;
  const t=tasks[inp.dataset.id]; if(!t) return;
  const raw=inp.value.trim(), v=raw===''?null:parseFloat(raw.replace(',','.'));
  if(v!==null&&(isNaN(v)||v<=0)){inp.value=t.rateExp??'';toast('Выработка должна быть положительным числом в выбранной единице расчёта');return}
  if(v===(t.rateExp??null)) return;
  const c=clone(t); c.rateExp=v; const nd=durFromRate(c,v);
  saveTask(c, v==null?'Выработка очищена':`Выработка ${nf(v,1)} ${rateUnit(t)}${nd&&nd!==t.dur?` — по ней длительность была бы ${nd} дн. вместо ${t.dur}. Пересчитать можно в «Выработки» или в карточке работы`:''}`);
});
let drag=null;
gw.addEventListener('pointerdown',e=>{
  const b=e.target.closest('.bar'); if(!b) return;
  const id=b.dataset.id;
  drag={id,el:b,x0:e.clientX,mode:e.target.classList.contains('rz')&&canWrite?'rz':'mv',l0:b.offsetLeft,w0:b.offsetWidth,moved:false};
  b.setPointerCapture(e.pointerId);
});
gw.addEventListener('pointermove',e=>{
  if(!drag) return; const dx=e.clientX-drag.x0;
  if(Math.abs(dx)>4) drag.moved=true;
  if(!drag.moved||!canWrite) return;
  hideTip();
  const dd=Math.round(dx/px);
  if(drag.mode==='mv') drag.el.style.left=(drag.l0+dd*px)+'px';
  else drag.el.style.width=Math.max(px,drag.w0+dd*px)+'px';
});
gw.addEventListener('pointerup',e=>{
  if(!drag) return; const d=drag; drag=null;
  if(!d.moved||!canWrite){openDrawer(d.id);return}
  const dd=Math.round((e.clientX-d.x0)/px); if(!dd){render();return}
  const t=clone(tasks[d.id]), r=S[d.id];
  if(d.mode==='rz'){ if(t.stretch){toast('Окончание этой работы задают связи — длительность меняется через них');render();return} t.dur=Math.max(1,(+t.dur||1)+dd);saveTask(t,`Длительность: ${t.dur} дн.`)}
  else{
    const ns=r.s+dd; t.cons=isoOf(ns);
    tasks[d.id]=t; compute();
    const got=S[d.id].s;
    saveTask(t,t.startFixed?`Фиксированное начало: ${fmt(ns)}`:got!==ns?`Начало ограничено связью: раньше ${fmt(got)} работа начаться не может`:`Начало не ранее ${fmt(ns)}`);
  }
});
gw.addEventListener('pointercancel',()=>{drag=null;render()});

// ---------- controls ----------
function seg(id,key){$(id).addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;ui[key]=b.dataset.v;[...$(id).children].forEach(x=>x.classList.toggle('on',x===b));if(key==='group')ui.collapsed.clear();render();if(key==='zoom')scrollToday()})}
seg('segGroup','group'); seg('segZoom','zoom');
$('kpis').addEventListener('click',e=>{const b=e.target.closest('.kpi');if(!b)return;const k=b.dataset.k;ui.kpi=(k==='all'||ui.kpi===k)?'':k;if(ui.kpi==='crit'&&ui.crit==='off'){criticalToolbar.enable();ui.crit=criticalToolbar.stageMode()?'stage':'project';}render()});
$('fSort').onchange=e=>{ui.sort=e.target.value;render()};
$('deadline').onchange=async e=>{
  if(!canWrite){e.target.value=settings.deadline||'';toast('У вас доступ только на просмотр');return}
  const v=e.target.value||null; settings.deadline=v; render();
  try{await db.doc('meta/settings').set(Object.assign({},settings,{deadline:v}));toast(v?'Срок сдачи: '+fmt(dn(v)):'Срок сдачи убран')}catch(err){handleWriteErr(err)}
};
$('fCat').onchange=e=>{ui.cat=e.target.value;W.filterChanged('fCat');render()};
$('fStage').onchange=e=>{ui.stage=e.target.value;W.filterChanged('fStage');render()};
$('fType').onchange=e=>{ui.type=e.target.value;W.filterChanged('fType');render()};
$('fCon').onchange=e=>{ui.con=e.target.value;W.filterChanged('fCon');render()};
let qt;$('fSearch').oninput=e=>{clearTimeout(qt);qt=setTimeout(()=>{ui.q=e.target.value;render()},150)};
$('bToday').onclick=scrollToday;
$('bCtl').onclick=()=>{const c=$('ctl').classList.toggle('show');$('bCtl').setAttribute('aria-expanded',c)};
$('showLinks').onchange=()=>{ui.links=$('showLinks').checked;render()};
$('bCollapse').onclick=()=>{if(cuts.active){cuts.toggleGroups();return;}
  if(ui.collapsed.size) ui.collapsed.clear();
  else { groups(filtered(false)).forEach(g=>{if(g.label!==null)ui.collapsed.add(g.key)}) }
  render();
};
const defaultFacadeDates=window.GPR_SHARE_VIEW.defaultPeriod(isoOf(TODAY));
$('bReset').onclick=()=>{Object.assign(ui,{cat:'',stage:'',type:'',con:'',q:'',kpi:''});W.clearFilters();$('fSearch').value='';$('lookAhead').value='';[$('facadeRangeStart').value,$('facadeRangeEnd').value]=defaultFacadeDates;$('facadePeriodOnly').checked=false;$('facadePeriodNotice').textContent='';render()};
$('statusDate').value=isoOf(TODAY);
[$('facadeRangeStart').value,$('facadeRangeEnd').value]=defaultFacadeDates;
$('statusDate').onchange=e=>{if(e.target.value){TODAY=dn(e.target.value);render();scrollToday()}};
function scrollToday(){const target=X(TODAY)-gw.clientWidth*0.3;gw.scrollLeft=Math.max(0,target)}

// ---------- toast ----------
let tt;function toast(m){const el=$('toast');el.textContent=m;el.style.display='block';clearTimeout(tt);tt=setTimeout(()=>el.style.display='none',3200)}
const clone=o=>JSON.parse(JSON.stringify(o,(k,v)=>k==='_m'?undefined:v));

// ---------- saving ----------
let readOnlyHit=false;
async function saveTask(t,msg){
  if(!canWrite){toast('Доступ только на просмотр');return false;}
  const body=clone(t);
  try{await db.collection('tasks').doc(t.id).set(body);if(msg)toast(msg);return true;}catch(e){handleWriteErr(e);return false;}
}
function handleWriteErr(e){
  if(store&&store.scheduleId){useData(store.snapshot());render();}
  $('saveStatus').textContent='Изменения не сохранены';
  banner('Не удалось сохранить: '+(e?.message||'ошибка соединения')+'. Карточка остаётся открытой; обновите график перед повтором.');toast('Изменения не сохранены');
}

// ---------- drawer ----------
const Entry=window.GPR_TASK_ENTRY;
let draft=null, dirty=false;
function openDrawer(id,isNew){
  if(inlineEdits.hasPending())return inlineEdits.flush().then(()=>openDrawer(id,isNew));
  ui.sel=id; draft=isNew?isNew:clone(tasks[id]); dirty=!!isNew;
  renderDrawer(); $('drawer').classList.add('open'); render();
}
function closeDrawer(){
  if(dirty&&canWrite&&!confirm('Изменения не сохранены. Закрыть без сохранения?')) return;
  $('drawer').classList.remove('open'); ui.sel=null; draft=null; dirty=false; render();
}
function facadePickerRows(){const root={id:'picker-facade-root',name:settings.title||'График',summary:true,parent:null,order:0},groups=Object.values(stages).sort((a,b)=>(a.order||0)-(b.order||0)).map((g,i)=>({id:'picker-stage-'+g.id,name:g.short||g.name,summary:true,parent:root.id,order:i})),ordered=sortTasks(Object.values(tasks).slice());return [root,...groups,...ordered.map((t,i)=>({...t,parent:stages[t.stage]?'picker-stage-'+t.stage:root.id,order:i,context:[t.section,t.contractor].filter(Boolean).join(' · ')}))];}
function taskOpts(exclude,selected){return window.GPR_TASK_PICKER.options(facadePickerRows(),exclude,selected).html;}
function facadePredRow(t,p,i,ro){const dis=ro?' disabled':'';return `<div class="predrow" data-i="${i}" data-pred="${i}"><div class="pred-picker"><input class="predSearch" type="search" placeholder="Название, раздел или номера через ;" aria-label="Поиск предшественника"${dis}><select class="pId predId" aria-label="Предшественник"${dis}>${taskOpts(t.id,p.id)}</select><small class="pred-search-count">По порядку графика · номер, работа и раздел</small></div><select class="pType" aria-label="Тип связи"${dis}>${['ОН','НН','ОО','НО'].map(x=>`<option${x===p.type?' selected':''}>${x}</option>`).join('')}</select><input class="pLag" type="number" aria-label="Лаг, дней" value="${p.lag||0}"${dis}>${ro?'':'<button type="button" class="btn pred-remove pDel">Удалить связь</button>'}</div>`;}
function renderDrawer(){
  const t=draft, ro=!canWrite, dis=ro?' disabled':'',drawer=$('drawer');
  const sameTask=drawer.dataset.task===t.id,scroll=sameTask?drawer.querySelector('.db')?.scrollTop:0;
  const predStatus=dirty&&sameTask&&$('dPredDirty')?.textContent?'Есть несохранённые изменения':'';
  drawer.dataset.task=t.id;
  const st=Object.values(stages).sort((a,b)=>a.order-b.order);
  const types=[...new Set(Object.values(tasks).map(x=>x.type).filter(Boolean))].sort();
  const cons=[...new Set(Object.values(tasks).map(x=>x.contractor).filter(Boolean))].sort();
  const succ=Object.values(tasks).filter(x=>(x.preds||[]).some(p=>p.id===t.id));
  const facts=Object.entries(t.facts||{}).sort((a,b)=>b[0].localeCompare(a[0]));
  const isNew=!tasks[t.id];
  $('drawer').innerHTML=`
  <div class="dh"><h2>${isNew?'Новая работа':'№ '+(t.num??window.GPR_TASK_PICKER.catalog(facadePickerRows()).numbers.get(t.id)??'')+' '+esc(t.name)}</h2><button class="x" id="dClose" aria-label="Закрыть">✕</button></div>
  <div class="db">${Entry.panel(stages[t.stage]?.name,esc)}
    ${t.sys?`<div class="sysn">Пометка при переносе из Excel: ${esc(t.sys)}</div>`:''}
    ${cycles.has(t.id)?'<div class="warnbox">Работа попала в замкнутую цепочку связей — уберите одну из связей.</div>':''}
    <div class="stats" id="dStats"></div>${!isNew?Entry.baselineButton(finishOf(t,S[t.id])!=null,{start:baseline.items[t.id]?.[0],finish:baseline.items[t.id]?.[1],readOnly:ro}):''}
    <div class="sect">Работа</div>
    <div class="f"><label>Название</label><input id="dName" value="${esc(t.name)}"${dis}></div><div class="f"><label>Статус работы</label><select id="dStatus"${dis}>${window.GPR_CUTS.statusOptions({...t,progress:t._m?.pct!=null?t._m.pct*100:undefined},isoOf(TODAY))}</select><small>Можно приостановить отдельную работу. Процент и сроки сохраняются; причину укажите в примечании.</small></div>
    <div class="g2">
      <div class="f"><label>Этап</label><select id="dStage"${dis}>${st.map(s=>`<option value="${s.id}"${s.id===t.stage?' selected':''}>${esc(s.short||s.name)}</option>`).join('')}</select></div>
      <div class="f"><label>Вид работ</label><input id="dType" list="dlTypes" value="${esc(t.type)}"${dis}></div>
    </div>
    <div class="g2">
      <div class="f"><label>Подрядчик</label><input id="dCon" list="dlCons" value="${esc(t.contractor)}" placeholder="не назначен"${dis}></div>
      <div class="f"><label>Категория</label><select id="dCat"${dis}><option value="facade"${t.cat==='facade'?' selected':''}>Фасад</option><option value="glass"${t.cat==='glass'?' selected':''}>Светопрозрачные</option><option value="prep"${t.cat==='prep'?' selected':''}>Леса и подготовка</option><option value="other"${t.cat==='other'?' selected':''}>Смежные работы и вехи</option></select></div>
    </div>
    ${facadePosition(t,ro)}
    <div class="f"><label>Раздел внутри этапа</label><input id="dSec" list="dlSecs" value="${esc(t.section||'')}" placeholder="например, Завершение СМР"${dis}></div>
    <datalist id="dlSecs"><option value="Завершение СМР"></datalist>
    <datalist id="dlTypes">${types.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="dlCons">${cons.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <div class="g3">
      <div class="f"><label>Ед. изм.</label><input id="dUnit" value="${esc(t.unit)}"${dis}></div>
      <div class="f"><label>Объём</label><input id="dVol" type="number" step="any" value="${t.vol??''}"${dis}></div>
      <div class="f"><label>Выполнено ранее</label><input id="dOpen" type="number" step="any" value="${t.open||''}" title="Объём, сделанный до подённого учёта"${dis}></div>
    </div>
    <div class="g2"><div class="f"><label>Готовность, %</label><input id="dPercent" type="number" min="0" max="100" step="0.1" value="${t.status==='completed'?100:t.progressMode==='percent'?t.manualPercent??0:window.GPR_CUTS.displayProgress((tasks[t.id]?._m?.pct||0)*100)}"${dis}></div><div class="f"><label><input type="checkbox" id="dProgressByFacts" ${t.progressMode!=='percent'?'checked':''}${dis} style="width:auto"> Считать по факту объёма</label></div></div>
    ${!t.vol?`<div class="f"><label><input type="checkbox" id="dClosed"${t.closed?' checked':''}${dis} style="width:auto"> Работа закрыта (для работ без объёма)</label></div>`:''}
    ${t.ms?'':`<div class="sect">Ресурсы</div><div class="g2">
      <div class="f"><label for="dResourceName">Название ресурса</label><input id="dResourceName" value="${esc(t.resourceName)}"${dis}></div>
      <div class="f"><label for="dPeople">Рабочих, чел.</label><input type="number" id="dPeople" min="0" step="1" value="${t.people===undefined&&t.rateBasis==='person'?t.rateResources??'':t.people??''}"${dis}></div>
    </div>`}
    ${t.vol&&!t.stretch&&!t.ms?`<div class="sect">Выработка</div>
    <div class="g2"><div class="f"><label>Единица расчёта</label><select id="dRateBasis"${dis}>${[['day','Общий темп за день'],['person','На человека за день'],['crew','На бригаду за день']].map(([v,l])=>`<option value="${v}" ${(t.rateBasis||'day')===v?'selected':''}>${l}</option>`).join('')}</select></div><div class="f"><label id="dResourceLabel">${t.rateBasis==='crew'?'Бригад':t.rateBasis==='person'?'Рабочих':'Количество ресурса'}</label><input id="dRateResources" type="number" min="1" step="1" value="${t.rateResources??''}" ${!t.rateBasis||t.rateBasis==='day'?'disabled':dis} placeholder="Укажите количество"></div></div><p class="rnote" id="dRateHelp">${esc(rateUnit(t))}. ${resourceFactor(t)?'Общий темп = заданная выработка × количество ресурса.':'Для расчёта укажите количество рабочих или бригад.'} Дни — календарные. Факт на человека требует отдельной истории численности.</p>
    <div class="g3">
      <div class="f"><label>Объём / календ. дни, ${esc(rateUnit(t))}</label><input value="${rateCalc(t)!=null?nf(rateCalc(t),2):'—'}" disabled></div>
      <div class="f"><label>Темп по дневному журналу</label><input value="${rateFact(t)!=null?nf(rateFact(t),2):'—'}" disabled></div>
      <div class="f"><label>Расчётная выработка, ${esc(rateUnit(t))}</label><input id="dRate" type="number" step="any" min="0" value="${t.rateExp??''}"${dis}></div>
    </div>
    ${ro?'':`<button class="btn" id="dRateApply">Пересчитать длительность по выработке</button>`}`:''}
    <div class="sect">Сроки и связи</div>
    <div class="g2">
      <div class="f"><label>Длительность, календ. дней</label><input id="dDur" type="number" min="1" value="${t.dur||''}"${dis}${t.stretch?' title="Для растягиваемой работы — длительность по умолчанию, если окончание не задано связью"':''}></div>
      <div class="f"><label for="dCons">${t.startFixed?'Начало (фиксированная дата)':t.preds?.length?'Начало не ранее':'Начало вручную'}</label><input id="dCons" type="date" value="${t.cons||''}"${dis}></div>
      ${t.actualStart?`<div class="f"><label>Факт начала</label><span>${fmt(dn(t.actualStart.slice(0,10)))}</span></div>`:''}
    </div>
    <label class="chk"><input type="checkbox" id="dStartFixed"${t.startFixed?' checked':''}${dis}> Зафиксировать дату начала</label>
    <p class="rnote" id="dStartConflict" role="status" hidden></p>
    ${t.finishOnly?`<div class="f"><label>Только дата завершения</label><input id="dFinishOnly" type="date" value="${esc(t.finishOnly)}"${dis}></div>`:''}
    <label class="chk"><input type="checkbox" id="dStretch"${t.stretch?' checked':''}${dis}><span>Растягивать по связям: начало задают связи ОН/НН, окончание — связи ОО/НО</span></label>
    <label class="chk"><input type="checkbox" id="dMs"${t.ms?' checked':''}${dis}><span>Веха (контрольное событие, ромб на графике)</span></label>
    <div class="f"><label>Предшественники. ОН — начать после окончания; НН — начать от начала; ОО — закончить от окончания; НО — закончить от начала. Лаг в днях, может быть отрицательным.</label></div>
    <div class="pred-dirty" id="dPredDirty" role="status">${predStatus}</div>
    <div id="dPreds">${(t.preds||[]).map((p,i)=>facadePredRow(t,p,i,ro)).join('')||'<div class="note-ro">Связей нет — работа начинается с даты «Начало не ранее» или с начала графика.</div>'}</div>
    ${ro?'':'<button class="btn" id="dAddPred">+ Связь</button>'}
    ${succ.length?`<div class="f" style="margin-top:10px"><label>От этой работы зависят</label><div class="succ">${succ.map(s=>`<a data-id="${s.id}">#${s.num} ${esc(s.name)} (${esc(stageOf(s)?.short||'')})</a>`).join('')}</div></div>`:''}
    <div class="sect">Факт по дням</div>
    ${ro?'':`<div class="factadd"><input type="date" id="fDate" value="${isoOf(TODAY)}"><input type="number" step="any" id="fVal" placeholder="${esc(t.unit||'объём')}"><button class="btn" id="fAdd">Внести</button></div>`}
    <div class="facts">${facts.length?`<table>${facts.map(([d,v])=>`<tr><td>${fmt(dn(d))}</td><td class="v">${nf(+v,2)} ${esc(t.unit)}</td><td style="width:28px">${ro?'':`<button class="x fDel" data-d="${d}" aria-label="Удалить">✕</button>`}</td></tr>`).join('')}</table>`:'<div class="note-ro" style="padding:8px">Фактических записей пока нет.</div>'}</div>
    <div class="sect">Примечание (комментарий из ГПР)</div>
    <div class="f"><textarea id="dNote" rows="3"${dis}>${esc(t.note)}</textarea></div>
    ${!isNew&&!ro?`<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px"><button class="btn" id="dUp">↑ Выше в этапе</button><button class="btn" id="dDown">↓ Ниже в этапе</button></div>`:''}
    ${!isNew&&!ro?`<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="dDup">Дублировать</button><button class="btn" id="dDel" style="color:var(--red)">Удалить работу</button></div>`:''}
  </div>
  ${ro?'':`<div class="df"><button class="btn dark" id="dSave">${isNew?'Добавить работу':'Сохранить изменения'}</button><button class="btn" id="dCancel">Отмена</button><span class="dirty" id="dDirty">${dirty?'есть несохранённые изменения':''}</span></div>`}`;
  refreshDrawerStats();
  drawer.querySelector('.db').scrollTop=scroll||0;
  bindDrawer();
}
function refreshDrawerStats(){
  const el=$('dStats'); if(!el||!draft) return;
  const real=tasks[draft.id];
  // compute stats on draft
  const saved=tasks[draft.id]; tasks[draft.id]=draft; compute();
  const r=S[draft.id], m=draft._m, FLd=FL[draft.id]??null;
  if(saved) tasks[draft.id]=saved; else delete tasks[draft.id];
  compute();
  const warning=$('dStartConflict');
  if(warning){
   warning.hidden=!r?.linkConflict;
   warning.textContent=r?.linkConflict?'Фиксированная дата конфликтует со связями. Проверьте сроки предшественников.':'';
  }
  const label=document.querySelector('[for="dCons"]');
  if(label)label.textContent=draft.startFixed?'Начало (фиксированная дата)':draft.preds?.length?'Начало не ранее':'Начало вручную';
  if(!m){el.innerHTML='';return}
  const rate=r&&m.vol&&TODAY>=r.s&&m.done>0?m.done/(TODAY-r.s+1):null;
  const fc=r&&m.vol?(m.complete?null:(rate?TODAY+Math.ceil((m.vol-m.done)/rate):null)):null;
  const need=r&&m.vol&&!m.complete?(m.vol-m.done)/Math.max(1,r.f-TODAY):null;
  const dev=m.plan!=null?m.done-m.plan:null;
  const shift=r&&m.bf!=null?r.f-m.bf:null;
  const fl=ui.crit==='stage'?FLd:facadeCritical?.reserve.get(draft.id)??null;
  el.innerHTML=`
    <div><span>Начало</span>${fmt(startOf(draft,r))}</div><div><span>Окончание</span>${draft.finishOnly?fmt(dn(draft.finishOnly)):r?fmt(r.f)+' ('+(r.f-r.s+1)+' дн.)':'—'}</div>
    <div><span>Выполнено</span>${m.vol?nf(m.done)+' из '+nf(m.vol)+' ('+Math.round(m.pct*100)+'%)':(m.complete?'закрыто':'—')}</div>
    <div><span>План на ${fmt(TODAY)}</span>${m.plan!=null?nf(m.plan):'—'}</div>
    <div><span>Отклонение от плана</span><b class="${dev==null?'':dev<-0.5?'bad':'ok'}">${dev==null?'—':(dev>0?'+':'')+nf(dev)}</b></div>
    <div><span>Нужный темп в день</span>${need!=null?nf(need):'—'}</div>
    <div><span>Прогноз окончания</span><b class="${fc&&r&&fc>r.f?'bad':''}">${fc?fmt(fc):(m.complete?'готово':'—')}</b></div>
    <div><span>Резерв времени${ui.crit==='stage'?' (до конца этапа)':' (по цепочке до цели)'}</span><b class="${fl==null?'':fl<=0?'bad':fl<=5?'warn':'ok'}">${fl==null?'—':fl+' дн.'+(fl<=0?' — критическая':'')}</b></div>
    <div><span>Сдвиг к базовому плану</span><b class="${shift>0?'bad':shift<0?'ok':''}">${shift==null?'—':(shift>0?'+':'')+shift+' дн.'}</b></div>`;
}
function readDraft(){
  const v=id=>$(id)?$(id).value:undefined;
  const t=draft;
  t.name=v('dName').trim(); t.stage=v('dStage'); t.type=v('dType').trim(); t.contractor=v('dCon').trim(); t.cat=v('dCat');
  t.unit=v('dUnit').trim();
  const vol=parseFloat(v('dVol')); t.vol=isNaN(vol)?null:vol;
  const op=parseFloat(v('dOpen')); t.open=isNaN(op)?0:op;
  const du=Number(v('dDur')); t.dur=!Number.isInteger(du)||du<1?null:du;
  t.cons=v('dCons')||null;if($('dStartFixed')?.checked)t.startFixed=true;else delete t.startFixed;if($('dFinishOnly')){if(t.cons){delete t.finishOnly;t.dur=t.dur||1;}else{t.finishOnly=v('dFinishOnly')||null;t.dur=0;}}
  if($('dClosed')) t.closed=$('dClosed').checked;if($('dPercent')){const n=Number(v('dPercent'));if(Number.isFinite(n)&&n>=0&&n<=100){t.manualPercent=n;t.progressMode=$('dProgressByFacts').checked?'volume':'percent';}}
  t.note=v('dNote');if($('dStatus'))t.status=v('dStatus');
  if(t.progressMode==='percent')window.GPR_CUTS.setManualProgress(t,t.manualPercent??0);
  if($('dResourceName'))t.resourceName=v('dResourceName').trim();
  if($('dPeople'))t.people=v('dPeople')===''?null:Number(v('dPeople'));
  if($('dRateBasis')){t.rateBasis=$('dRateBasis').value;t.rateResources=Number($('dRateResources').value)||null;}
  if($('dRate')){const rv=parseFloat(($('dRate').value||'').replace(',','.')); t.rateExp=isNaN(rv)||rv<=0?null:rv}
  if($('dBefore')&&$('dBefore').dataset.stage===t.stage)Entry.place(Object.values(tasks),t,v('dBefore'),'stage');
  t.section=(v('dSec')||'').trim(); t.stretch=$('dStretch').checked; t.ms=$('dMs').checked;
  if(t.ms) t.dur=0;
  t.preds=[...document.querySelectorAll('#dPreds .predrow')].map(r=>({id:r.querySelector('.pId').value,type:r.querySelector('.pType').value,lag:parseInt(r.querySelector('.pLag').value)||0}));
}
function markDirty(){dirty=true;const d=$('dDirty');if(d)d.textContent='есть несохранённые изменения';readDraft();refreshDrawerStats()}
function bindDrawer(){
  $('dClose').onclick=closeDrawer;
  document.querySelectorAll('.succ a').forEach(a=>a.onclick=()=>{if(dirty&&!confirm('Изменения не сохранены. Перейти без сохранения?'))return;dirty=false;openDrawer(a.dataset.id)});
  if(!canWrite) return;
  $('drawer').querySelectorAll('.db input,.db select,.db textarea').forEach(el=>{if(['fDate','fVal','dPercent','dStatus','dStartFixed'].includes(el.id)||el.closest('[data-pred],[data-task-baseline-fields]'))return;el.addEventListener('input',markDirty);el.addEventListener('change',markDirty)});
  $('dStartFixed').onchange=()=>{if(!$('dStartFixed').checked&&tasks[draft.id]?.startFixed&&$('dPreds').querySelector('.predrow'))$('dCons').value='';markDirty();};
  const markPredDirty=()=>{
   $('dPredDirty').textContent='Есть несохранённые изменения';
   markDirty();
  };
  window.GPR_TASK_PICKER.bind($('dPreds'),facadePickerRows(),draft.id,markPredDirty);
  $('dStage').addEventListener('change',()=>{readDraft();draft.order=Entry.position(Object.values(tasks),draft,'','stage');dirty=true;renderDrawer();});
  if($('dPercent'))$('dPercent').addEventListener('input',()=>{
   const percent=Number($('dPercent').value);
   $('dProgressByFacts').checked=false;
   const pending={status:$('dStatus').value};
   if(Number.isFinite(percent)&&percent>=0&&percent<=100)window.GPR_CUTS.syncTaskCompletion(pending,percent);
   $('dStatus').value=pending.status;
   if($('dClosed'))$('dClosed').checked=percent===100;
   markDirty();
  });
  if($('dStatus'))$('dStatus').addEventListener('change',()=>{
   if($('dStatus').value==='completed'){
    $('dPercent').value='100';
    $('dProgressByFacts').checked=false;
    if($('dClosed'))$('dClosed').checked=true;
   }else if($('dStatus').value&&Number($('dPercent').value)===100){
    $('dStatus').value='completed';
    toast('Сначала укажите готовность ниже 100%.');
    return;
   }
   markDirty();
  });
  if($('dRateBasis')) $('dRateBasis').addEventListener('change',()=>{readDraft();draft.rateExp=null;dirty=true;renderDrawer();});
  if($('dRateApply')) $('dRateApply').onclick=()=>{
    readDraft(); if(!resourceFactor(draft)){toast('Укажите количество рабочих или бригад');return;} const rate=draft.rateExp||rateFact(draft);
    if(!(rate>0)){toast('Введите выработку в поле «Фактическая / экспертная»');return}
    const saved=tasks[draft.id]; tasks[draft.id]=draft; compute(); const nd=durFromRate(draft,rate); if(saved)tasks[draft.id]=saved; compute();
    if(!nd){toast('Работа уже выполнена — пересчитывать нечего');return}
    $('dDur').value=nd; draft.dur=nd; markDirty(); toast(`Длительность ${nd} дн. по выработке ${nf(rate,1)} ${rateUnit(draft)} — нажмите «Сохранить изменения»`);
  };
  $('dAddPred').onclick=()=>{
   const host=$('dPreds'),rows=facadePickerRows(),picker=window.GPR_TASK_PICKER;
   if(!picker.catalog(rows).rows.some(t=>t.id!==draft.id))return;
   host.querySelector('.note-ro')?.remove();
   host.insertAdjacentHTML('beforeend',facadePredRow(draft,{id:'',type:'ОН',lag:0},host.children.length,false));
   const row=host.lastElementChild;
   picker.bind(row,rows,draft.id,markPredDirty);
   markPredDirty();
   row.querySelector('.predSearch').focus({preventScroll:true});
  };
  $('dPreds').onclick=e=>{
   const button=e.target.closest('.pDel');
   if(!button)return;
   const row=button.closest('.predrow');
   row.remove();
   markPredDirty();
   $('dAddPred').focus({preventScroll:true});
 };
  $('fAdd').onclick=()=>{
    readDraft();const d=$('fDate').value,val=parseFloat($('fVal').value);
    if(!d||isNaN(val)){toast('Укажите дату и объём');return}
    draft.facts=draft.facts||{}; draft.facts[d]=(+draft.facts[d]||0)+val; dirty=true;
    if(tasks[draft.id]) { doSave('Факт внесён: '+nf(val,2)+' '+(draft.unit||'')+' за '+fmt(dn(d))) } else renderDrawer();
  };
  document.querySelectorAll('.fDel').forEach(b=>b.onclick=()=>{readDraft();delete draft.facts[b.dataset.d];dirty=true;if(tasks[draft.id])doSave('Запись факта удалена');else renderDrawer()});
  $('dSave').onclick=()=>{readDraft();doSave(tasks[draft.id]?'Сохранено':'Работа добавлена')};
  if($('taskBaseline'))$('taskBaseline').onclick=()=>fixFacadeTaskBaseline().catch(handleWriteErr);
  if($('taskBaselineDates'))$('taskBaselineDates').onclick=()=>fixFacadeTaskBaseline(true).catch(handleWriteErr);
  $('dCancel').onclick=()=>{dirty=false;closeDrawer()};
  const mv=async dir=>{
    if(dirty&&!confirm('Изменения не сохранены. Переместить без сохранения?'))return;
    const me=tasks[draft.id]; const sib=Object.values(tasks).filter(x=>x.stage===me.stage).sort((a,b)=>(a.order||0)-(b.order||0)||a.num-b.num);
    const i=sib.findIndex(x=>x.id===me.id), j=i+dir; if(j<0||j>=sib.length){toast(dir<0?'Работа уже первая в этапе':'Работа уже последняя в этапе');return}
    [sib[i],sib[j]]=[sib[j],sib[i]];
    const changed=[]; sib.forEach((x,k)=>{if(x.order!==k){const c=clone(x);c.order=k;tasks[c.id]=c;changed.push(c)}});
    dirty=false; render();
    try{ for(const c of changed) await db.collection('tasks').doc(c.id).set(clone(c)); if(ui.sort!=='gpr')toast('Порядок изменён — он виден в режиме «Порядок как в ГПР»'); }
    catch(e){handleWriteErr(e)}
    draft=clone(tasks[me.id]); renderDrawer();
  };
  if($('dUp')) $('dUp').onclick=()=>mv(-1);
  if($('dDown')) $('dDown').onclick=()=>mv(1);
  if($('dDup')) $('dDup').onclick=()=>{
    if(dirty&&!confirm('Изменения не сохранены. Продолжить без сохранения?'))return;
    const n=clone(tasks[draft.id]); n.id=db.collection('tasks').doc().id; n.num=nextNum(); n.name=n.name+' (копия)'; n.facts={}; n.open=0; n.closed=false; delete n.startConfirmation; delete n.actualStart; n.sys=''; n.order=(n.order||0)+0.5;
    dirty=false; openDrawer(n.id,n);
  };
  if($('dDel')) $('dDel').onclick=async()=>{
    const id=draft.id, deps=Object.values(tasks).filter(x=>(x.preds||[]).some(p=>p.id===id));
    if(!confirm(`Удалить работу «${draft.name}»?`+(deps.length?` От неё зависят ${deps.length} работ — связи с ней будут убраны.`:'')))return;
    const wasDirty=dirty;
    try{
      dirty=false;await taskBatch.deleteTasks([id]);
      $('drawer').classList.remove('open');ui.sel=null;draft=null;toast('Работа удалена');
    }catch(e){dirty=wasDirty;handleWriteErr(e)}
  };
}
// ---- выработки ----
function rateUnit(t){const u=t.unit||'ед.';return u+({day:'/день',person:'/чел.-день',crew:'/бриг.-день'}[t.rateBasis||'day']||'/день')}
function resourceFactor(t){return !t.rateBasis||t.rateBasis==='day'?1:(+t.rateResources>0?+t.rateResources:null)}
function rateCalc(t){if(t.finishOnly)return null;const v=+t.vol||0,r=S[t.id],d=r?r.f-r.s+1:(+t.dur||0),k=resourceFactor(t);return v&&d&&k?v/d/k:null}
function rateFact(t){if(t.rateBasis&&t.rateBasis!=='day')return null;const rows=Object.entries(t.facts||{}).filter(([d,q])=>d<=isoOf(TODAY)&&Number.isFinite(+q)).sort();if(!rows.length)return null;const n=TODAY-dn(rows[0][0])+1;return n>0?rows.reduce((a,[,q])=>a+(+q),0)/n:null}
function durFromRate(t,rate){rate=rate??t.rateExp;const v=+t.vol||0,k=resourceFactor(t);if(!(rate>0)||!v||!k||t.stretch||t.ms)return null;const m=t._m,r=S[t.id];if(m&&m.complete)return null;const pace=rate*k;if(r&&TODAY>r.s&&m&&m.done>0){const elapsed=TODAY-r.s;return Math.max(elapsed+1,elapsed+Math.ceil(Math.max(0,v-m.done)/pace))}return Math.max(1,Math.ceil(Math.max(0,v-(m?m.done:0))/pace))}
function nextNum(){return Math.max(0,...Object.values(tasks).map(t=>t.num||0))+1}
async function fixFacadeTaskBaseline(manual=false){
 if(!canWrite||store.writing||$('taskBaselineDates').disabled)return;
 if(dirty)throw Error('Сначала сохраните изменения карточки.');
 const t=tasks[draft.id],r=S[t.id],start=startOf(t,r),finish=finishOf(t,r);
 if(!manual&&finish==null)throw Error('У работы нет текущих сроков.');
 const button=$('taskBaseline'),datesButton=$('taskBaselineDates'),wasDisabled=button.disabled;
 button.disabled=datesButton.disabled=true;
 try{
  const schedule=store.scheduleId,baseRow=store.rows.get(store.key('meta','baseline'));
  const opts={schedule,baseline:'baseline',baselineVersion:baseRow?.version};
  if(manual)await Entry.saveBaselineDates(client,{...opts,task:t,start:$('taskBaseStart').value,finish:$('taskBaseFinish').value});
  else await Entry.fixBaseline(client,{...opts,task:t.id,taskVersion:store.rows.get(store.key('task',t.id))?.version,start:start==null?null:isoOf(start),finish:isoOf(finish)});
  if(store.scheduleId!==schedule||draft?.id!==t.id)return;
  dirty=false;$('drawer').classList.remove('open');draft=null;
  await loadSchedule(schedule);openDrawer(t.id);toast('Базовые даты работы сохранены');
 }finally{
  if(button.isConnected){button.disabled=wasDisabled;datesButton.disabled=false;}
 }
}
async function doSave(msg){
  const t=draft;
  if(!t.name){toast('Введите название работы');return}
  if(t.startFixed&&!t.cons){toast('Укажите фиксированную дату начала');return}
  if(t.people!=null&&(!Number.isInteger(t.people)||t.people<0)){toast('Укажите целое число рабочих от нуля.');return}
  if(t.rateBasis!=='day'&&t.rateBasis&&t.rateExp>0&&!resourceFactor(t)){toast('Для выработки на ресурс укажите количество');return}
  if(t.preds.some(p=>!p.id)){toast('Выберите предшественника или удалите пустую связь.');return;}
  for(const p of t.preds){ if(wouldCycle(t.id,p.id)){toast(`Связь с #${tasks[p.id]?.num} создаст замкнутый круг — выберите другую работу`);return} }
  const seen=new Set();t.preds=t.preds.filter(p=>{const key=JSON.stringify([p.id,p.type,p.lag]);return !seen.has(key)&&seen.add(key);});
  if(!await saveTask(clone(t),msg)){dirty=true;renderDrawer();return;}
  dirty=false;draft=clone(tasks[t.id]||t);renderDrawer();
}
function facadePosition(t,ro){const rows=Object.values(tasks),next=Entry.next(rows,t,'stage');return `<div class="f"><label for="dBefore">Разместить перед</label><select id="dBefore" data-stage="${esc(t.stage)}" ${ro?'disabled':''}>${Entry.siblings(rows,t,'stage').map(x=>`<option value="${esc(x.id)}" ${x.id===next?'selected':''}>#${x.num} ${esc(x.name)}</option>`).join('')}<option value="" ${!next?'selected':''}>В конце выбранного этапа</option></select><small class="entry-placement-note">Позиция отображается в режиме «Порядок как в ГПР».</small></div>`;}
function addFacadeTask(context={}){if(!canWrite)return;if(dirty&&!confirm('Закрыть несохранённые изменения?'))return;const source=context.after?tasks[context.after]:null,st=context.stage||source?.stage||ui.stage||Object.values(stages).sort((a,b)=>a.order-b.order)[0]?.id;if(!st){toast('Сначала создайте этап через «Порядок этапов».');return;}const id=db.collection('tasks').doc().id,rows=Object.values(tasks),period=facadePeriod(),start=period&&(TODAY<period.start||TODAY>period.finish)?isoOf(period.start):isoOf(TODAY),t={id,num:nextNum(),stage:st,order:999,name:'',unit:source?.unit||'м²',vol:null,open:0,facts:{},preds:[],cons:start,dur:5,type:context.type??source?.type??ui.type??'',cat:source?.cat||ui.cat||'facade',contractor:context.contractor??source?.contractor??'',closed:false,note:'',sys:'',section:source?.section||'',stretch:false,ms:false,progressMode:'percent',manualPercent:0};t.order=Entry.position(rows,t,source?Entry.next(rows,source,'stage'):'','stage');openDrawer(id,t);$('dName').focus();}
$('bAdd').onclick=()=>addFacadeTask();
gw.addEventListener('click',e=>{const group=e.target.closest('[data-entry-facade]'),after=e.target.closest('[data-entry-after]');if(!group&&!after)return;e.stopPropagation();if(after){addFacadeTask({after:after.dataset.entryAfter});return;}const key=group.dataset.entryFacade,kind=group.dataset.entryKind;addFacadeTask(kind==='stage'?{stage:key}:kind==='type'?{type:key}:{contractor:key});});

// ---------- stages modal ----------
function openStages(){
  const list=Object.values(stages).sort((a,b)=>a.order-b.order);
  const cnt=id=>Object.values(tasks).filter(t=>t.stage===id).length;
  $('modal').innerHTML=`<div class="dh"><h2>Порядок этапов</h2><button class="x" id="mClose" aria-label="Закрыть">✕</button></div>
  <div class="db" id="mList">${list.map((s,i)=>`<div class="strow" data-id="${s.id}"><span class="num">${i+1}</span><input value="${esc(s.name)}" aria-label="Название этапа"><button class="btn mUp"${i===0?' disabled':''} aria-label="Выше">↑</button><button class="btn mDn"${i===list.length-1?' disabled':''} aria-label="Ниже">↓</button><button class="x mDel" title="${cnt(s.id)?'В этапе есть работы — сначала перенесите их':'Удалить этап'}"${cnt(s.id)?' disabled':''}>✕</button></div>`).join('')}
  <button class="btn" id="mAdd">+ Этап</button></div>
  <div class="df"><button class="btn dark" id="mSave">Сохранить</button><button class="btn" id="mCancel">Отмена</button></div>`;
  $('modalBg').style.display='flex';
  const rows=()=>[...document.querySelectorAll('#mList .strow')];
  const renum=()=>rows().forEach((r,i,a)=>{r.querySelector('.num').textContent=i+1;r.querySelector('.mUp').disabled=i===0;r.querySelector('.mDn').disabled=i===a.length-1});
  $('mList').onclick=e=>{
    const r=e.target.closest('.strow');
    if(e.target.classList.contains('mUp')&&r.previousElementSibling){r.parentNode.insertBefore(r,r.previousElementSibling);renum()}
    if(e.target.classList.contains('mDn')&&r.nextElementSibling?.classList.contains('strow')){r.parentNode.insertBefore(r.nextElementSibling,r);renum()}
    if(e.target.classList.contains('mDel')){r.dataset.del='1';r.style.display='none'}
    if(e.target.id==='mAdd'){const id=db.collection('stages').doc().id;const d=document.createElement('div');d.className='strow';d.dataset.id=id;d.dataset.new='1';d.innerHTML=`<span class="num"></span><input value="Новый этап" aria-label="Название этапа"><button class="btn mUp">↑</button><button class="btn mDn">↓</button><button class="x mDel">✕</button>`;e.target.before(d);renum()}
  };
  const close=()=>{$('modalBg').style.display='none'};
  $('mClose').onclick=close; $('mCancel').onclick=close;
  $('mSave').onclick=async()=>{
    try{
      let i=0;
      for(const r of rows()){
        const id=r.dataset.id;
        if(r.dataset.del){ if(stages[id]) await db.collection('stages').doc(id).delete(); continue }
        const name=r.querySelector('input').value.trim()||'Без названия';
        const m=name.match(/^Этап\s*([\d.]+)/); const short=m?'Этап '+m[1]:name.slice(0,24);
        const old=stages[id];
        if(!old||old.name!==name||old.order!==i) await db.collection('stages').doc(id).set({id,name,short,order:i});
        i++;
      }
      close(); toast('Этапы сохранены');
    }catch(e){handleWriteErr(e)}
  };
}
$('bStages').onclick=openStages;
// ---- сводная по выработкам ----
function rateGroups(){
  compute(); const map=new Map();
  for(const t of Object.values(tasks)){
    if(!(+t.vol>0)||t.stretch||t.ms) continue;
    const u=rateUnit(t); const k=(t.type||'Прочее')+'|'+u; if(!map.has(k)) map.set(k,{type:t.type||'Прочее',unit:u||'—',items:[]});
    map.get(k).items.push(t);
  }
  const out=[];
  for(const g of map.values()){
    let vol=0,dur=0,fd=0,fdays=0,nExp=0,volExp=0,durExpOnly=0,curDur=0,newDur=0,changed=0;
    const exps=new Set();
    for(const t of g.items){
      const r=S[t.id]; const d=r?r.f-r.s+1:(+t.dur||0); const k=resourceFactor(t);if(k){vol+=+t.vol;dur+=d*k;}
      const m=t._m; const observed=rateFact(t);if(observed!=null){fd+=observed;fdays++;}
      if(t.rateExp>0&&resourceFactor(t)){nExp++;exps.add(t.rateExp);volExp+=+t.vol;durExpOnly+=(+t.vol)/t.rateExp}
      const nd=durFromRate(t); if(nd&&t.dur){curDur+=t.dur;newDur+=nd;if(nd!==t.dur)changed++}
    }
    out.push(Object.assign(g,{n:g.items.length,vol,dur,rCalc:dur?vol/dur:null,rFact:fdays?fd/fdays:null,nExp,rExp:durExpOnly?volExp/durExpOnly:null,single:exps.size===1&&nExp===g.items.length?[...exps][0]:null,curDur,newDur,changed}));
  }
  return out.sort((a,b)=>a.type.localeCompare(b.type,'ru'));
}
function openRates(){
  const gs=rateGroups(); const ro=!canWrite;
  const tot=gs.reduce((a,g)=>({changed:a.changed+g.changed,cur:a.cur+g.curDur,nw:a.nw+g.newDur}),{changed:0,cur:0,nw:0});
  const pct=(a,b)=>a!=null&&b?`<span class="${a<b?'up':'dn'}">${a>=b?'+':''}${Math.round((a/b-1)*100)}%</span>`:'';
  $('modal').className='modal wide';
  $('modal').innerHTML=`<div class="dh"><h2>Сводная по выработкам, по видам работ</h2><button class="x" id="mClose" aria-label="Закрыть">✕</button></div>
  <div class="db">
    <p class="rnote">Расчётная — объём ÷ длительность по графику. Темп по факту рассчитывается только из дневных записей: от первой записи до отчётной даты. Начальный накопительный остаток в этот темп не входит. Экспертная — то, что вы ввели: в колонке «Заданная» у работы или здесь сразу на весь вид работ. Единица расчёта указана в каждой группе: за день, на человека или на бригаду. Группы с разными единицами не смешиваются.</p>
    <div style="overflow-x:auto"><table class="rtab"><thead><tr><th>Вид работ</th><th>Ед.</th><th>Работ</th><th>Объём</th><th>Выр. расчётная</th><th>Выр. по факту</th><th>Факт к расч.</th><th>Выр. экспертная</th><th>Экспертная к расч.</th>${ro?'':'<th>Задать на весь вид</th>'}<th>Сумма дней сейчас → по эксп.</th></tr></thead><tbody>
    ${gs.map((g,i)=>`<tr><td class="nm">${esc(g.type)}</td><td>${esc(g.unit)}</td><td>${g.n}</td><td>${nf(g.vol,0)}</td><td>${nf(g.rCalc,1)}</td><td>${g.rFact!=null?nf(g.rFact,1):'—'}</td><td>${pct(g.rFact,g.rCalc)}</td>
      <td>${g.rExp!=null?nf(g.rExp,1)+(g.nExp<g.n?` <span style="color:var(--muted)">(${g.nExp} из ${g.n})</span>`:''):'—'}</td><td>${pct(g.rExp,g.rCalc)}</td>
      ${ro?'':`<td><input type="number" step="any" min="0" data-g="${i}" class="gRate" value="${g.single??''}" placeholder="${g.rFact!=null?nf(g.rFact,1):''}"></td>`}
      <td>${g.curDur?`${g.curDur} → <b class="${g.newDur>g.curDur?'up':g.newDur<g.curDur?'dn':''}">${g.newDur}</b>`:'—'}</td></tr>`).join('')}
    </tbody></table></div>
  </div>
  ${ro?'':`<div class="df"><button class="btn" id="mSetRates">Сохранить выработки по видам</button><button class="btn dark" id="mApply"${tot.changed?'':' disabled'}>Пересчитать длительности по экспертным выработкам (${tot.changed} работ)</button><button class="btn" id="mClear">Очистить экспертные выработки</button><button class="btn" id="mCancel">Закрыть</button></div>`}`;
  $('modalBg').style.display='flex';
  const close=()=>{$('modalBg').style.display='none';$('modal').className='modal'};
  $('mClose').onclick=close; if($('mCancel'))$('mCancel').onclick=close;
  if(ro) return;
  $('mSetRates').onclick=async()=>{
    const ch=[];
    document.querySelectorAll('.gRate').forEach(inp=>{const g=gs[+inp.dataset.g]; const raw=inp.value.trim(); if(raw==='')return; const v=parseFloat(raw.replace(',','.')); if(!(v>0))return;
      for(const t of g.items){ if(t.rateExp!==v){const c=clone(t);c.rateExp=v;ch.push(c)} }});
    if(!ch.length){toast('Введите выработку хотя бы для одного вида работ');return}
    for(const c of ch){tasks[c.id]=c} render(); toast(`Сохраняю выработки: ${ch.length} работ…`);
    try{for(const c of ch) await db.collection('tasks').doc(c.id).set(clone(c)); toast(`Экспертные выработки сохранены для ${ch.length} работ`)}catch(e){handleWriteErr(e)}
    openRates();
  };
  $('mApply').onclick=async()=>{
    const ch=[]; for(const g of gs) for(const t of g.items){const nd=durFromRate(t); if(nd&&nd!==t.dur){const c=clone(t);c.dur=nd;ch.push(c)}}
    if(!ch.length) return;
    if(!confirm(`Изменить длительность ${ch.length} работ по экспертным выработкам? Сумма дней по этим работам: ${tot.cur} → ${tot.nw}. Связанные работы сдвинутся автоматически.`)) return;
    const endBefore=Math.max(...Object.values(S).filter(Boolean).map(r=>r.f));
    for(const c of ch){tasks[c.id]=c} render();
    const endAfter=Math.max(...Object.values(S).filter(Boolean).map(r=>r.f));
    try{for(const c of ch) await db.collection('tasks').doc(c.id).set(clone(c)); toast(`Длительности пересчитаны: ${ch.length} работ. Окончание графика ${fmt(endBefore)} → ${fmt(endAfter)}`)}catch(e){handleWriteErr(e)}
    openRates();
  };
  $('mClear').onclick=async()=>{
    const ch=Object.values(tasks).filter(t=>t.rateExp!=null).map(t=>{const c=clone(t);c.rateExp=null;return c});
    if(!ch.length){toast('Экспертных выработок нет');return}
    if(!confirm(`Очистить экспертные выработки у ${ch.length} работ? Длительности не изменятся.`))return;
    for(const c of ch){tasks[c.id]=c} render();
    try{for(const c of ch) await db.collection('tasks').doc(c.id).set(clone(c)); toast('Экспертные выработки очищены')}catch(e){handleWriteErr(e)}
    openRates();
  };
}
$('bRates').onclick=openRates;
$('modalBg').addEventListener('click',e=>{if(e.target===$('modalBg'))$('modalBg').style.display='none'});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('modalBg').style.display==='flex'){$('modalBg').style.display='none';$('modal').className='modal'}else if($('drawer').classList.contains('open'))closeDrawer()}});

// ---------- shared working view and baseline cut ----------
function cutSchedule(data){const by=Object.fromEntries(data.tasks.map(t=>[t.id,t])),out={},active=new Set,ps=dn(data.settings.projectStart||'2026-09-20');function visit(id){if(id in out)return out[id];const t=by[id];if(!t||active.has(id))return null;if(t.finishOnly){const f=dn(t.finishOnly);return out[id]={s:f,f};}if((!t.ms&&!(t.dur>0)&&!t.stretch)||(t.ms&&!t.cons&&!t.preds?.length))return out[id]=null;active.add(id);const dates=facadeDates(t,by,visit,ps);active.delete(id);return out[id]=dates;}data.tasks.forEach(t=>visit(t.id));return out;}
async function refreshCut(){if(cutBusy)return;if(dirty){toast('Сначала сохраните или закройте карточку.');return;}cutBusy=true;const day=$('cutDate').value,now=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());try{if(!day)throw Error('Укажите дату среза.');cutState=day<now?await store.asOf(day):null;$('cutNotice').textContent=day<now?'Сохранённое состояние на '+day+' относительно действующего базового плана.':'Текущий график относительно базового плана'+(baseline.date?' от '+baseline.date:'')+'.';render();}catch(e){cutState=false;$('cutNotice').textContent=e.message;if(facadeView==='cut')$('gwrap').innerHTML='<div class="empty">'+esc(e.message)+'</div>';}finally{cutBusy=false;}}
function renderFacadeCut(){if(cutState===false){$('gwrap').innerHTML='<div class="empty">На выбранную дату сохранённого состояния нет. Выберите текущую дату или более позднюю сохранённую редакцию.</div>';return;}const data=cutState||snapshot(),dates=cutState?cutSchedule(data):S,selected=new Set(filtered(false,dates).map(t=>t.id));let rows=data.tasks.filter(t=>(selected.has(t.id)||cutState&&!tasks[t.id])&&inFacadePeriod(dates[t.id]));const horizon=+$('lookAhead').value;if(horizon){const a=dn($('cutDate').value);rows=rows.filter(t=>dates[t.id]&&dates[t.id].s<=a+horizon-1&&dates[t.id].f>=a);}const delta=n=>n==null?'—':(n>0?'+':'')+n+' дн.';const cell=n=>`<td class="${n>0?'bad':n<0?'good':''}">${delta(n)}</td>`;const renderRow=t=>{const r=dates[t.id],b=baseline.items[t.id];return `<tr><td class="cut-name"><b>${esc(t.name)}</b><small>${esc(stages[t.stage]?.short||stages[t.stage]?.name||'')}${t.contractor?' · '+esc(t.contractor):''}</small></td><td>${!cutState&&canWrite&&!t.ms&&!t.stretch&&!t.finishOnly?`<input class="durin" type="number" min="1" data-id="${esc(t.id)}" value="${t.dur}" aria-label="Длительность, дней">`:r&&!t.finishOnly?r.f-r.s+1:'—'}</td><td>${b?fmt(dateNumber(b[0])):'—'}</td><td>${b?fmt(dateNumber(b[1])):'—'}</td><td>${fmt(startOf(t,r))}</td><td>${fmt(finishOf(t,r))}</td>${cell(r&&b&&b[0]&&!t.finishOnly?r.s-dn(b[0]):null)}${cell(r&&b&&b[1]?r.f-dn(b[1]):null)}</tr>`;};const stageMap=Object.fromEntries(data.stages.map(s=>[s.id,s]));const body=groups(rows,dates,stageMap).map(g=>{if(g.label===null)return g.items.map(renderRow).join('');const closed=ui.collapsed.has(g.key);return `<tr class="cut-group" data-g="${esc(g.key)}"><th colspan="8"><button type="button" aria-expanded="${!closed}">${closed?'▸':'▾'} ${esc(g.label)} <span>${g.items.length} работ</span></button></th></tr>`+(closed?'':g.items.map(renderRow).join(''));}).join('');$('gwrap').innerHTML=`<table class="facade-cut"><thead><tr><th>Работа / местоположение</th><th>Дней</th><th>Базовое начало</th><th>Базовое окончание</th><th>Текущее начало</th><th>Текущее окончание</th><th>Сдвиг начала</th><th>Сдвиг окончания</th></tr></thead><tbody>${body}</tbody></table>`;}
$('cutDate').value=isoOf(TODAY);$('compact').onchange=()=>{document.body.classList.toggle('compact-rows',$('compact').checked);render();};document.body.classList.add('compact-rows');$('nameWidth').oninput=()=>{document.documentElement.style.setProperty('--name-width',$('nameWidth').value+'px');updateRateColumns();render();};function updateRateColumns(){const actual=$('showActualRate').checked,planned=$('showPlannedRate').checked;document.body.classList.toggle('hide-actual-rate',!actual);document.body.classList.toggle('hide-planned-rate',!planned);document.documentElement.style.setProperty('--lw',((+$('nameWidth').value||460)+525+(planned?108:0)+(actual?80:0)+(window.GPR_WORKSPACE.quantity()?130:0)+(window.GPR_WORKSPACE.showContractor()?178:0)+(ui.crit!=='off'?76:0))+'px');}
for(const id of ['showActualRate','showPlannedRate'])$(id).onchange=()=>{updateRateColumns();render();};updateRateColumns();
function showFacadeGroups(){
  if(ui.group==='none'){ui.group='stage';$('segGroup').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.v==='stage'));}
  ui.collapsed.clear();$('segGroup').querySelectorAll('button').forEach(b=>b.disabled=false);
}
$('lookAhead').onchange=()=>{
  $('facadeRangeStart').value='';$('facadeRangeEnd').value='';$('facadePeriodNotice').textContent='';
  if($('lookAhead').value){showFacadeGroups();ui.zoom='week';$('segZoom').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.v==='week'));}
  render();
};
let facadePeriodTimer;
function applyFacadePeriod(){
  const a=$('facadeRangeStart').value,b=$('facadeRangeEnd').value;
  const ok=facadePeriod();
  if((a||b)&&!ok){$('facadePeriodNotice').textContent=validFacadeDate(a)&&validFacadeDate(b)?'Укажите начало не позже окончания и период не более 730 дней.':'Введите обе даты полностью, включая четырёхзначный год.';return;}
  $('facadePeriodNotice').textContent='';
  if(ok){$('lookAhead').value='';showFacadeGroups();}
  render();gw.scrollLeft=0;
}
for(const id of ['facadeRangeStart','facadeRangeEnd'])$(id).onchange=()=>{
  clearTimeout(facadePeriodTimer);facadePeriodTimer=setTimeout(applyFacadePeriod,450);
};
$('facadePeriodOnly').onchange=applyFacadePeriod;
$('includeOverdue').onchange=render;$('refreshCut').onclick=refreshCut;$('cutDate').onchange=refreshCut;
$('facadeViews').querySelectorAll('button').forEach(b=>b.onclick=async()=>{await inlineEdits.flush();facadeView=b.dataset.view;$('facadeViews').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));if(facadeView==='cut'){$('criticalToolbar').hidden=true;await cuts.activate();}else{cuts.deactivate();render();}});
async function saveCalendarFact(id,day,raw){
 if(dirty)throw Error('Сначала сохраните карточку');
 const t=clone(tasks[id]),cutoff=isoOf(TODAY);
 if(!t||!(t.vol>0))throw Error('Задайте общий объём и единицу в карточке работы');
 if(raw!==''&&(!Number.isFinite(+raw)||+raw<0))throw Error('Объём — число ≥ 0');
 W.putFact(t,day,raw,cutoff,(tasks[id]._m?.pct||0)*100);
 if(t.progressMode!=='percent'&&t.status==='completed'){t.status='';t.closed=false;}
 if(day<=cutoff){
  const progress=100*W.done(t,cutoff)/t.vol;
  t.closed=progress>=100;
  window.GPR_CUTS.syncTaskCompletion(t,progress);
 }
 if(!await saveTask(t,'Дневной факт сохранён'))throw Error('Факт не сохранён. Проверьте сообщение об ошибке.');
}
function selectionMetricRows(){return filtered(false,S,true).map(t=>({id:t.id,name:t.name,milestone:!!t.ms,start:startOf(t,S[t.id])==null?null:isoOf(startOf(t,S[t.id])),finish:finishOf(t,S[t.id])==null?null:isoOf(finishOf(t,S[t.id])),baseStart:baseline.items[t.id]?.[0],baseFinish:baseline.items[t.id]?.[1],progress:100*t._m.pct,duration:t.dur}));}
function renderSelectionMetrics(){window.GPR_WORKSPACE.renderMetrics(selectionMetricRows(),{id:store.scheduleId,asOf:isoOf(TODAY),historyStart:baseline.historyStart||'2026-11-17',getHistory:d=>cuts.state(d)});}
function facadePrintBase(items){const dates=items.map(t=>baseline.items[t.id]).filter(Boolean),starts=dates.map(b=>b[0]).filter(Boolean).sort(),ends=dates.map(b=>b[1]).filter(Boolean).sort();return {baseStart:starts[0]||null,baseFinish:ends.at(-1)||null};}
function facadePrintRows(){const data=cutState&&facadeView==='cut'?cutState:snapshot(),dates=cutState&&facadeView==='cut'?cutSchedule(data):S,by=new Map(data.tasks.map(t=>[t.id,t])),rows=[],options=facadePrintOptions();for(const g of groups(filtered(false))){if(g.label!==null)rows.push({id:'print-group-'+g.key,name:g.label,summary:true,sectionKey:g.key,...facadePrintBase(g.items),start:g.s==null?null:isoOf(g.s),finish:g.f==null?null:isoOf(g.f),duration:g.s==null?'—':g.f-g.s+1,progress:nf(g.percent,1)+'%'});if($('printScope').value==='visible'&&ui.collapsed.has(g.key)&&facadeView!=='cut')continue;for(const liveTask of g.items){const t=by.get(liveTask.id);if(!t)continue;const r=dates[t.id],b=baseline.items[t.id];rows.push({id:t.id,sectionKey:g.key,parent:g.label!==null?'print-group-'+g.key:null,facts:t.facts,unit:t.unit,quantity:window.GPR_WORKSPACE.done(t)+' / '+(t.vol??'—'),preds:(t.preds||[]).map(p=>({...p,label:tasks[p.id]?.name||p.id})),name:t.name,contractor:t.contractor,comment:t.note??t.comment,resourceName:t.resourceName,people:t.people===undefined&&t.rateBasis==='person'?t.rateResources:t.people,zone:stages[t.stage]?.short||stages[t.stage]?.name||'',context:[stages[t.stage]?.short,options.showContractor?null:t.contractor].filter(Boolean).join(' · '),start:startOf(t,r)==null?null:isoOf(startOf(t,r)),finish:finishOf(t,r)==null?null:isoOf(finishOf(t,r)),baseStart:b?.[0],baseFinish:b?.[1],duration:t.finishOnly?'—':r?r.f-r.s+1:'—',progress:t.factProgressOpening&&isoOf(TODAY)<t.factProgressOpening.from?nf(t.factProgressOpening.percent)+'%':t.progressMode==='percent'?nf(t.manualPercent||0)+'%':t.vol?nf(Math.min(100,100*((+t.open||0)+Object.entries(t.facts||{}).filter(([d])=>d<=isoOf(TODAY)).reduce((a,[,b])=>a+(+b||0),0))/t.vol))+'%':t.closed?'100%':'—',milestone:t.ms,category:t.cat==='glass'?'row-glazing':t.cat==='facade'?'row-facade':''});}}const result=window.GPR_REPORT.filterRows(rows,options);result.metricRows=selectionMetricRows();result.dependencyRows=data.tasks;result.criticalSource=data.tasks.map(t=>{
 const finish=finishOf(t,dates[t.id]),start=startOf(t,dates[t.id])??(t.ms?finish:null);
 const stage=data.stages.find(s=>s.id===t.stage);
 return {...t,criticalContext:[stage?.name||stage?.short,t.section,t.type].filter(Boolean).join(' · '),
  start:start==null?null:isoOf(start),finish:finish==null?null:isoOf(finish)};
 });return result;}
function facadePrintCritical(){
 if(ui.crit!=='stage')return {criticalIds:facadeCritical?.critical||new Set(),criticalLinks:facadeCritical?.links||new Set()};
 const criticalIds=new Set(Object.values(tasks).filter(isCrit).map(t=>t.id)),criticalLinks=new Set();
 for(const id of criticalIds)for(const p of tasks[id].preds||[])if(criticalIds.has(p.id))criticalLinks.add(Critical.edgeKey(p.id,id,p));
 return {criticalIds,criticalLinks};
}
function facadePrintOptions(){return{span:$('printScale').value==='fit'?dn($('printEnd').value)-dn($('printStart').value)+1:+$('printScale').value,mode:window.GPR_WORKSPACE.facts()?'facts':facadeView==='cut'?'cut':'gantt',showLinks:$('printLinks').checked,showCriticalPath:$('printCriticalPath').checked,criticalTarget:criticalToolbar.target(),criticalStageMode:ui.crit==='stage',criticalFinish:ui.crit!=='stage'&&Number.isFinite(facadeCritical?.forecast)?isoOf(facadeCritical.forecast):null,...facadePrintCritical(),...window.GPR_WORKSPACE.printOptions(settings.title),date:fmt(dn($('cutDate').value)),baseline:baseline.date||'не задан',today:isoOf(TODAY),paper:$('paper').value,start:$('printStart').value,end:$('printEnd').value};}
function estimatePrint(){try{const rows=facadePrintRows(),o=facadePrintOptions();$('printEstimate').textContent=window.GPR_WORKSPACE.pageEstimate(rows,o);}catch(e){$('printEstimate').textContent=e.message;}}
window.GPR_WORKSPACE.mount(document.querySelector('.top'),render);window.GPR_WORKSPACE.printControls();
const holidays=window.GPR_HOLIDAYS.mount($('facadeRangeEnd').closest('label'),()=>[
 $('facadeRangeStart').value||isoOf(T0),$('facadeRangeEnd').value||isoOf(T1)
]);
$('bPrint').onclick=async()=>{await inlineEdits.flush();if(cuts.active){cuts.print();return;}window.GPR_WORKSPACE.configurePrint({mode:window.GPR_WORKSPACE.facts()?'facts':facadeView==='cut'?'cut':'gantt',context:true,quantityAvailable:Object.values(tasks).some(t=>t.vol>0),profile:'facade'});$('printScaleLabel').hidden=facadeView==='cut';compute();if(facadeView==='cut'&&cutState===false){toast('Нет сохранённого состояния для печати.');return;}const selected=filtered(false).map(t=>S[t.id]).filter(Boolean);if(!selected.length){toast('Нет работ со сроками для печати.');return;}$('printStart').value=$('facadeRangeStart').value||isoOf(facadePeriod()?.start??($('lookAhead').value?dn($('cutDate').value):Math.min(...selected.map(t=>t.s))));$('printEnd').value=isoOf(facadePeriod()?.finish??($('lookAhead').value?dn($('cutDate').value)+ +$('lookAhead').value-1:Math.max(...selected.map(t=>t.f))));$('printCriticalPath').disabled=facadeView!=='gantt'||W.facts();$('printCriticalPath').checked=!$('printCriticalPath').disabled&&criticalToolbar.active();estimatePrint();$('printDialog').showModal();};$('printDialog').addEventListener('change',estimatePrint);
$('doPrint').onclick=async()=>{const button=$('doPrint');button.disabled=true;button.textContent='Подготовка…';try{await new Promise(resolve=>setTimeout(resolve,0));window.GPR_REPORT.preview(document,facadePrintRows(),facadePrintOptions());$('printDialog').close();}catch(e){toast(e.message);}finally{button.disabled=false;button.textContent='Открыть печать';}};
// ---------- optional Sunday allowance ----------
$('bSundays').onclick=()=>{if(dirty){toast('Сначала сохраните или закройте карточку.');return;}compute();const list=filtered(false),plans=list.map(t=>({...window.GPR_FACADE_OPTIONS.proposal(t,S[t.id],t._m.complete),start:S[t.id]?.s,finish:S[t.id]?.f,task:t}));$('modal').className='modal sunday-modal';$('modal').innerHTML=`<div class="dh"><h2>Воскресенья в текущей выборке</h2><button class="x" id="sundayClose">✕</button></div><div class="db"><p>Расчёт по текущему интервалу каждой работы, включая начало и окончание. Можно добавить найденное количество воскресений к длительности. После применения связанные сроки пересчитаются. Повторно уже применённая прибавка не предлагается.</p><table class="sunday-table"><thead><tr><th></th><th>Работа</th><th>Сейчас, дн.</th><th>Воскресений</th><th>Предложение, дн.</th></tr></thead><tbody>${plans.map(p=>`<tr><td><input type="checkbox" data-sunday="${esc(p.id)}" ${canWrite&&p.eligible?'checked':'disabled'}></td><td>${esc(p.task.name)}${p.reason?`<small>${esc(p.reason)}</small>`:''}</td><td>${p.duration}</td><td>${p.count}</td><td>${p.eligible?p.proposed:'—'}</td></tr>`).join('')}</tbody></table></div><div class="df"><button class="btn" id="sundayCancel">Закрыть</button>${canWrite?'<button class="btn dark" id="sundayApply">Применить выбранные</button>':''}<span id="sundayStatus" role="status"></span></div>`;$('modalBg').style.display='flex';const close=()=>{$('modalBg').style.display='none';$('modal').className='modal';};$('sundayClose').onclick=$('sundayCancel').onclick=close;if(!canWrite)return;$('sundayApply').onclick=async()=>{const selected=[...document.querySelectorAll('[data-sunday]:checked')].map(x=>plans.find(p=>p.id===x.dataset.sunday)).filter(p=>p?.eligible);if(!selected.length){$('sundayStatus').textContent='Выберите работы';return;}const button=$('sundayApply');button.disabled=true;let saved=0;try{for(const p of selected){const current=tasks[p.id];if(!current||current.dur!==p.duration)throw Error('Длительность изменилась. Откройте расчёт заново.');const next=clone(current);next.dur=p.proposed;next.sundayAdjustment={baseDuration:p.duration,added:p.count,appliedDuration:p.proposed,sourceStart:isoOf(p.start),sourceFinish:isoOf(p.finish),at:new Date().toISOString()};await db.collection('tasks').doc(next.id).set(next);saved++;$('sundayStatus').textContent=`Сохранено ${saved} из ${selected.length}`;}close();toast(`Воскресенья добавлены: ${saved} работ`);}catch(e){$('sundayStatus').textContent=`Сохранено ${saved} из ${selected.length}. ${e.message}`;}finally{button.disabled=false;}};};
// ---------- baseline ----------
$('bBase').onclick=async()=>{
  if(!confirm('Сохранить текущие сроки всех работ как новый базовый план? Старый базовый план будет заменён.'))return;
  const items={}; for(const id in S){if(S[id])items[id]=[startOf(tasks[id],S[id])==null?null:isoOf(startOf(tasks[id],S[id])),isoOf(finishOf(tasks[id],S[id]))]}
  try{await db.doc('meta/baseline').set({date:isoOf(TODAY),...(baseline.historyStart?{historyStart:baseline.historyStart}:{}),items,links:Object.fromEntries(Object.values(tasks).map(t=>[t.id,clone(t.preds||[])]))});toast('Базовый план зафиксирован на '+fmt(TODAY))}catch(e){handleWriteErr(e)}
};

// ---------- export ----------
function snapshot(){return {tasks:Object.values(tasks).map(clone),stages:Object.values(stages).map(clone),settings:clone(settings),baseline:clone(baseline)}}
function downloadFile(name,text,type){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('bDl').onclick=()=>downloadFile('LIV_фасады_'+isoOf(TODAY)+'.json',JSON.stringify({kind:'liv-facade-artifact-v1',reportDate:isoOf(TODAY),data:snapshot()},null,2),'application/json');
function downloadDetailedSchedule(){compute();const rows=[['ID','Этап','Работа','Статус','Ед. объёма','Объём','Выполнено','Объём / календарные дни','Расчётная выработка','Выработка фактическая','Ед. выработки','Количество ресурса','Начало','Окончание','Предшественники','Примечание'],...filtered(true).map(t=>[t.num,stageOf(t)?.short,t.name,facadeTaskStatus(t).label,t.unit,t.vol,t._m.done,rateCalc(t),t.rateExp,rateFact(t),rateUnit(t),t.rateResources,startOf(t,S[t.id])==null?'':isoOf(startOf(t,S[t.id])),finishOf(t,S[t.id])==null?'':isoOf(finishOf(t,S[t.id])),t.preds.map(p=>'#'+tasks[p.id]?.num+' '+p.type+(p.lag>=0?'+':'')+p.lag).join('; '),t.note])];const cell=v=>{let s=String(v??'');if(/^[=+@-]/.test(s)&&typeof v!=='number')s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};downloadFile('LIV_фасады.csv','\ufeff'+rows.map(r=>r.map(cell).join(';')).join('\r\n'),'text/csv;charset=utf-8')};
const ScheduleTools=window.GPR_SCHEDULE_TOOLS;
$('bCsv').onclick=()=>{
 if(loadingSchedule)return;
 compute();
 const map=t=>{
  const range=S[t.id],start=startOf(t,range),finish=finishOf(t,range),b=baseline.items[t.id],status=facadeTaskStatus(t);
  return {num:t.num,name:t.name,note:t.note??t.comment,percent:(t._m?.pct||0)*100,
   start:start==null?'':isoOf(start),finish:finish==null?'':isoOf(finish),
   actualStart:t.actualStart,actualFinish:t.actualFinish,finishRule:t.finishOnly||t.actualFinish?null:{subtract:1},
   baseStart:b?.[0],baseFinish:b?.[1],shift:finish!=null&&b?.[1]?finish-dn(b[1]):null,
   days:range?(t.finishOnly?0:range.f-range.s+1):null,status:status.label,statusKind:status.kind,
   contractor:t.contractor,resource:t.resourceName,milestone:t.ms,critical:criticalToolbar.active()&&isCrit(t)};
 };
 const rows=list=>groups(list).flatMap(g=>{
  const work=g.items.map(t=>({...map(t),depth:g.label===null?0:1}));
  if(g.label===null)return work;
  const starts=work.map(t=>t.start).filter(Boolean).sort(),ends=work.map(t=>t.finish).filter(Boolean).sort();
  const start=starts[0],finish=ends.at(-1),b=facadePrintBase(g.items);
  return [{name:g.label,group:true,depth:0,start,finish,...b,percent:g.percent,
   days:start&&finish?dn(finish)-dn(start)+1:null,shift:finish&&b.baseFinish?dn(finish)-dn(b.baseFinish):null},...work];
 });
 const selection=rows(filtered(false)),all=rows(Object.values(tasks).filter(t=>!t.hidden));
 const range=facadePeriod(),schedule=store.scheduleId;
 ScheduleTools.openExport({title:settings.title,selection,all,period:range?{start:isoOf(range.start),finish:isoOf(range.finish)}:null,
  detailed:downloadDetailedSchedule,canExport:()=>!loadingSchedule&&store.scheduleId===schedule});
};
// ---------- init ----------
function setEditUi(){['bAdd','bStages','bBase'].forEach(id=>$(id).hidden=!canWrite);$('deadline').disabled=!canWrite;$('bDl').hidden=false;}
function banner(m,...btns){const b=$('banner');b.textContent=m;for(const [label,fn] of btns){const x=document.createElement('button');x.textContent=label;x.onclick=fn;b.appendChild(x)}b.style.display=m?'block':'none'}
function useData(sd){
  tasks={};for(const t of sd.tasks||[])tasks[t.id]=clone(t);
  stages={};for(const s of sd.stages||[])stages[s.id]=clone(s);
  settings=Object.assign({projectStart:'2026-11-01',title:'График работ'},sd.settings||{});
  baseline=sd.baseline||{items:{}};loaded.tasks=loaded.stages=true;$('deadline').value=settings.deadline||'';
}
const client=window.supabase.createClient(window.GPR_CONFIG.url,window.GPR_CONFIG.publishableKey,{global:{fetch:window.GPR_SAVE_NOTICE.watchFetch(window.GPR_CONFIG.url)},auth:{storageKey:'gpr-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const store=new window.GPR_DATA.Store(client);
let scheduleList=[],session=null,loadingSchedule=false,refreshingAuth=false;
function facadeCutRows(data,onlyVisible=false,complete=false){
 const saved={tasks,stages};try{tasks=Object.fromEntries(data.tasks.map(t=>[t.id,clone(t)]));stages=Object.fromEntries(data.stages.map(t=>[t.id,clone(t)]));compute();
 const rows=[];for(const g of groups(onlyVisible?filtered(false,S,complete):Object.values(tasks))){const groupId=g.label===null?null:'cut-group-'+ui.group+'-'+(ui.group==='stage'?(stages[g.key]?.order??g.key):g.key);if(groupId)rows.push({id:groupId,name:g.label,parent:null,summary:true,start:g.s==null?null:isoOf(g.s),finish:g.f==null?null:isoOf(g.f),order:rows.length,depth:0});for(const t of g.items){const r=S[t.id];rows.push({...t,id:t.id,parent:groupId,summary:false,filterStageLabel:stageOf(t)?.name,filterCritical:isCrit(t),order:rows.length,depth:groupId?1:0,context:[stages[t.stage]?.short,t.section,t.contractor].filter(Boolean).join(' · '),start:startOf(t,r)==null?null:isoOf(startOf(t,r)),finish:finishOf(t,r)==null?null:isoOf(finishOf(t,r))});}}return rows;
 }finally{tasks=saved.tasks;stages=saved.stages;compute();}
}
async function saveCutComment(id,value){
 await inlineEdits.flush();
 if(!canWrite||store.writing||dirty)throw Error('Закройте карточку и дождитесь завершения сохранения.');
 const task=tasks[id];
 if(!task)throw Error('Работа не найдена в текущем графике.');
 const next=clone(task);
 window.GPR_CUTS.setTaskComment(next,value);
 await store.save('task',id,next);
 useData(store.snapshot());
}
const cuts=new window.GPR_CUTS.Controller({client,id:()=>store.scheduleId,normalize:d=>facadeCutRows(d),updateFilters:rows=>renderFilters(rows.length?rows:undefined),visible:d=>facadeCutRows(d,true),printPeriod:()=>{const p=$('facadePeriodOnly').checked&&facadePeriod();return p&&p.start+'/'+p.finish;},metricRows:d=>facadeCutRows(d,true,true),canEdit:()=>canWrite&&!store.writing,canSeeAdjustments:()=>canWrite,saveComment:saveCutComment,archiveTasks:id=>taskBatch.archive(id),onBaselineChanged:record=>{
 if(record.id!=='baseline')return;
 store.rows.set(store.key('meta',record.id),record);
 baseline=record.data;
},openTask:id=>openDrawer(id),host:$('gwrap'),mount:$('facadeViews'),title:()=>W.title(settings.title),baseId:()=> 'baseline',blocked:()=>{if(dirty){toast('Сначала сохраните или закройте карточку.');return true;}return false;}});
const taskBatch=window.GPR_TASK_BATCH.mount({
 client,id:()=>store.scheduleId,host:gw,mount:$('calendarControlRow'),
 search:()=>ui.q,notice:toast,
 canEdit:()=>canWrite&&!store.writing,
 canSelect:()=>canWrite&&facadeView==='gantt'&&!W.facts(),
 version:id=>store.rows.get(store.key('task',id))?.version,
 blocked:()=>{if(!dirty)return false;toast('Сначала сохраните или закройте карточку.');return true;},
 flush:()=>inlineEdits.flush(),refresh:async()=>{await store.load(store.scheduleId);applyConfirmed();}
});
$('facadeViews').querySelector('[data-view="cut"]').textContent='Срез / динамика';
for(const id of ['cutDate','refreshCut']){const el=$(id);(el.closest('label')||el).hidden=true;}

function updateAccess(){
  const changed=canWrite!==(store.canEdit&&!loadingSchedule);canWrite=store.canEdit&&!loadingSchedule;
  setEditUi();$('accessStatus').textContent=canWrite?'Владелец · редактирование':session?'Вы вошли · только просмотр':'Только просмотр · вход не требуется';
  $('loginButton').hidden=!!session;$('logoutButton').hidden=!session;if(changed&&loaded.tasks)render();
}
function applyConfirmed(){useData(store.snapshot());cuts.invalidate();render();updateAccess();}
async function saveFacadeTaskWithUndo(id,data){
  const schedule=store.scheduleId,key=store.key('task',id),before=store.rows.get(key)?.data;
  const saved=await store.save('task',id,data);
  const equal=window.GPR_TASK_BATCH.sameData;
  if(before&&!equal(before,saved.data))taskBatch.record('Правка «'+saved.data.name+'»',async()=>{
    if(!equal(store.rows.get(key)?.data,saved.data))throw Error('Работа изменена после этого действия. Обновите график перед отменой.');
    await store.save('task',id,before);
    applyConfirmed();
    if(draft?.id===id){draft=clone(tasks[id]);renderDrawer();}
  },schedule);
}
function makeServerDb(){
  const kind=col=>col==='tasks'?'task':col==='stages'?'stage':'meta';
  const ref=(col,id)=>({id,
    set:async data=>{
      if(!canWrite)throw Error('Доступ только на просмотр.');
      $('saveStatus').textContent='Сохранение…';
      try{
        if(col==='tasks')await saveFacadeTaskWithUndo(id,data);
        else await store.save(kind(col),id,data);
        applyConfirmed();$('saveStatus').textContent='Сохранено';
      }catch(e){$('saveStatus').textContent='Не сохранено';throw e;}
    },
    delete:async()=>{if(!canWrite)throw Error('Доступ только на просмотр.');$('saveStatus').textContent='Удаление…';try{await store.remove(kind(col),id);applyConfirmed();$('saveStatus').textContent='Сохранено';}catch(e){$('saveStatus').textContent='Не сохранено';throw e;}}
  });
  return {collection:col=>({doc:id=>ref(col,id||'gpr-'+crypto.randomUUID())}),doc:path=>{const [col,id]=path.split('/');return ref(col,id);}};
}
db=makeServerDb();
const shareView=window.GPR_SHARE_VIEW.mount({
 host:document.querySelector('.top'),tabs:$('facadeViews'),cuts,workspace:gw,facade:true,
 schedule:()=>store.scheduleId,title:()=>$('ttl').textContent,render,
 extra:()=>({group:ui.group,zoom:ui.zoom,kpi:ui.kpi,closed:[...ui.collapsed]}),
 applyExtra(data={}){
  Object.assign(ui,{cat:$('fCat').value,stage:$('fStage').value,type:$('fType').value,con:$('fCon').value,
   q:$('fSearch').value,sort:$('fSort').value,links:$('showLinks').checked});
  ui.crit=criticalToolbar.active()?criticalToolbar.stageMode()?'stage':'project':'off';
  for(const [id,key] of [['segGroup','group'],['segZoom','zoom']]){
   const buttons=[...$(id).querySelectorAll('button')];
   if(buttons.some(b=>b.dataset.v===data?.[key]))ui[key]=data[key];
   buttons.forEach(b=>b.classList.toggle('on',b.dataset.v===ui[key]));
  }
  if(['','crit','late','risk','done','ready','start','over'].includes(data?.kpi))ui.kpi=data.kpi;
  if(Array.isArray(data?.closed))ui.collapsed=new Set(data.closed.filter(x=>typeof x==='string'));
 },
 async activate(tab){
  if($('statusDate').value)TODAY=dn($('statusDate').value);
  if(tab==='cut')await $('facadeViews').querySelector('[data-view="cut"]').onclick();
  else render();
 }
});
async function loadSchedule(id){
  await inlineEdits.flush();
  if(id!==store.scheduleId&&inlineEdits.entries.size){
   if(!confirm('В таблице есть несохранённые значения. Переключить график без них?')){$('scheduleSelect').value=store.scheduleId;return;}
   inlineEdits.entries.clear();
  }
  const route=await window.GPR_CUTS.scheduleUrl(client,id);if(route.startsWith('mockup.html')){location.href=route;return;}
  if(loadingSchedule)return;
  if(store.writing)throw Error('Дождитесь завершения сохранения.');
  if(dirty&&!confirm('В карточке есть несохранённые изменения. Обновить график без них?')){$('scheduleSelect').value=store.scheduleId;return;}
  loadingSchedule=true;canWrite=false;store.canEdit=false;setEditUi();$('scheduleSelect').disabled=true;$('reloadSchedule').disabled=true;$('saveStatus').textContent='Загрузка…';
  try{
    const data=await store.load(id);dirty=false;draft=null;ui.sel=null;ui.collapsed.clear();ui.stage='';ui.type='';ui.con='';$('drawer').classList.remove('open');
    cutState=null;useData(data);cuts.invalidate();render();const url=new URL(location.href);url.searchParams.set('schedule',id);history.replaceState(null,'',url);$('scheduleSelect').value=id;
    await shareView.ready();$('saveStatus').textContent='Данные загружены';banner('');requestAnimationFrame(scrollToday);
  }catch(error){banner('График не загружен: '+(error.message||'ошибка соединения'));$('saveStatus').textContent='Ошибка загрузки';throw error;}
  finally{loadingSchedule=false;$('scheduleSelect').disabled=false;$('reloadSchedule').disabled=false;updateAccess();}
}
async function loadScheduleList(){
  scheduleList=await store.schedules();const select=$('scheduleSelect');select.replaceChildren();
  for(const s of scheduleList){const option=document.createElement('option');option.value=s.id;option.textContent=s.title;select.appendChild(option);}
  ScheduleTools.addOption(select,!!session&&await ScheduleTools.canCreate(client));
  if(store.scheduleId)select.value=store.scheduleId;
  if(!scheduleList.length)throw Error('Нет доступных графиков. Войдите, если график закрыт.');
  return scheduleList;
}
async function refreshAuth(){
  if(refreshingAuth)return;refreshingAuth=true;
  try{const r=await client.auth.getSession();if(r.error)throw r.error;session=r.data.session;await loadScheduleList();if(store.scheduleId){await store.permission();updateAccess();}else{const requested=new URL(location.href).searchParams.get('schedule');await loadSchedule(scheduleList.find(s=>s.id===requested)?.id||scheduleList.find(s=>s.id==='facade-main')?.id||scheduleList[0].id);}}
  catch(error){banner(error.message||'Не удалось подключиться к графику');$('saveStatus').textContent='Нет подключения';}
  finally{refreshingAuth=false;updateAccess();}
}
$('scheduleSelect').onchange=async event=>{
 const select=event.currentTarget,id=select.value;
 if(id!==ScheduleTools.ADD){loadSchedule(id).catch(e=>toast(e.message));return;}
 select.value=store.scheduleId;
 try{
  await inlineEdits.flush();
  if(store.writing||dirty&&!confirm('Переключить график без сохранения карточки?'))return;
  ScheduleTools.openCreate(client);
 }catch(e){toast(e.message);}
};
$('reloadSchedule').onclick=()=>loadSchedule(store.scheduleId||$('scheduleSelect').value).catch(e=>toast(e.message));
$('loginButton').onclick=()=>{$('loginError').textContent='';$('loginDialog').showModal();$('loginEmail').focus();};
$('loginCancel').onclick=()=>{$('loginDialog').close();$('loginPassword').value='';};
$('loginForm').onsubmit=async event=>{
  event.preventDefault();const button=$('loginSubmit');button.disabled=true;$('loginError').textContent='';
  try{const r=await client.auth.signInWithPassword({email:$('loginEmail').value.trim(),password:$('loginPassword').value});if(r.error)throw r.error;$('loginPassword').value='';$('loginDialog').close();await refreshAuth();if(!canWrite)toast('Вход выполнен. У этого аккаунта нет права редактировать график.');}
  catch(error){$('loginError').textContent=error.message||'Не удалось войти';}
  finally{button.disabled=false;}
};
$('logoutButton').onclick=async()=>{if(store.writing){toast('Дождитесь сохранения');return;}if(dirty&&!confirm('Выйти без сохранения изменений карточки?'))return;const r=await client.auth.signOut({scope:'local'});if(r.error){toast(r.error.message);return;}canWrite=false;store.canEdit=false;taskBatch.clearHistory();dirty=false;draft=null;$('drawer').classList.remove('open');await refreshAuth();};
client.auth.onAuthStateChange(event=>{
 if(event==='SIGNED_OUT'){store.canEdit=false;canWrite=false;taskBatch.clearHistory();cuts.clearPrivateAdjustments();}
 setTimeout(()=>refreshAuth(),0);
});
window.addEventListener('beforeunload',event=>{if(dirty||store.writing){event.preventDefault();event.returnValue='';}});
StartConfirmation.bind(gw,{
 read:id=>{
  const task=tasks[id],range=S[id];
  if(canWrite&&task&&facadeStartReminder(task,range,StartConfirmation.today()))
   return {id,name:task.name,start:isoOf(range.s)};
 },
 save:async ({id,start},action,value)=>{
  await inlineEdits.flush();
  if(!canWrite||store.writing||dirty)throw Error('Закройте карточку и дождитесь завершения сохранения.');
  const task=tasks[id],range=S[id],day=StartConfirmation.today();
  if(!task||!range||isoOf(range.s)!==start||!facadeStartReminder(task,range,day))throw Error('Работа изменена. Откройте уточнение заново.');
  const next=clone(task);
  StartConfirmation.apply(next,action,value,start,day);
  if(action==='plan'){
   next.cons=value;
   const planned=cutSchedule({settings,tasks:Object.values(tasks).map(t=>t.id===id?next:t)})[id];
   if(planned?.s!==dn(value))
    throw Error('Связи или дата начала проекта допускают старт не ранее '+fmt(planned?.s)+'.');
  }
  if(!await saveTask(next,'Уточнение старта сохранено'))throw Error('Изменения не сохранены. Обновите график и повторите.');
 }
});
$('startReminderOnly').onchange=render;
window.GPR_EDITOR={rateUnit,resourceFactor,rateCalc,rateFact,durFromRate,compute,snapshot,openDrawer,getTasks:()=>tasks,getSchedule:()=>S,refresh:()=>loadSchedule(store.scheduleId)};
refreshAuth();

})();







