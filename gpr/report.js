'use strict';
(function(root){
const DAY=86400000,esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),day=s=>Date.parse(String(s).slice(0,10)+'T00:00:00Z'),fmt=n=>new Date(n).toLocaleDateString('ru-RU',{timeZone:'UTC'});
function sheetSize(paper,orientation){
 const width=paper==='A4'?277:400,height=paper==='A4'?190:277;
 return orientation==='portrait'?{width:height,height:width}:{width,height};
}
function paperOrientation(o){return o.orientation==='portrait'?'portrait':'landscape';}
function calendarSpan(start,finish){
 const first=day(start),last=day(finish);
 return Number.isFinite(first)&&Number.isFinite(last)&&last>=first?{start:first,end:last+DAY}:null;
}
function overlaps(t,start,end){return day(t.start)<=day(end)&&day(t.finish)>=day(start);}
function filterRows(rows,o){if(!o.intervalOnly)return rows;const by=new Map(rows.map(t=>[t.id,t])),keep=new Set;for(const t of rows){if(t.summary)continue;if(!overlaps(t,o.start,o.end)&&!(o.intervalBasis==='either'&&overlaps({start:t.baseStart,finish:t.baseFinish},o.start,o.end)))continue;keep.add(t);const seen=new Set;for(let parent=by.get(t.parent);parent&&!seen.has(parent);parent=by.get(parent.parent)){seen.add(parent);keep.add(parent);}}return rows.filter(t=>keep.has(t));}
function refreshGroups(rows){const by=new Map(rows.map(t=>[t.id,t])),desc=new Map;for(const t of rows){if(t.summary)continue;const seen=new Set;for(let id=t.parent;by.has(id)&&!seen.has(id);id=by.get(id).parent){if(!desc.has(id))desc.set(id,[]);desc.get(id).push(t);seen.add(id);}}
 return rows.map(t=>{if(!t.summary||!desc.has(t.id))return t;const leaves=desc.get(t.id),m=metrics(leaves),min=k=>leaves.map(t=>t[k]).filter(Boolean).sort()[0]||null,max=k=>leaves.map(t=>t[k]).filter(Boolean).sort().at(-1)||null;return {...t,start:min('start'),finish:max('finish'),baseStart:min('baseStart'),baseFinish:max('baseFinish'),duration:'—',progress:groupProgress.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%'};});}
function isCombinedPrint(o){return o.profile==='combined-main'||o.combinedPrint===true;}
function combinedRows(rows,sourceRows=rows){
 const dirs=['Кровля','Кладка','Инж.здания'],result=[];
 for(const direction of dirs){const works=rows.filter(t=>!t.summary&&(t.after||t.before||t).direction===direction);if(!works.length)continue;
  const dirId='report-direction-'+direction,group=(id,name,parent,items,level)=>{const ref=items[0]?.after||items[0]?.before||items[0],full=sourceRows.filter(t=>{const v=t.after||t.before||t;return !t.summary&&v.direction===direction&&(level===0||['building','block','reservoir','floor'].every(k=>(v[k]||'')===(ref?.[k]||'')));}),ds=k=>items.map(t=>t[k]).filter(Boolean).sort(),m=metrics(full.length?full:items);return {id,name,parent,summary:true,reportLevel:level,direction,start:ds('start')[0],finish:ds('finish').at(-1),baseStart:ds('baseStart')[0],baseFinish:ds('baseFinish').at(-1),progress:m.progress==null?'—':m.progress.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%'};};
  result.push(group(dirId,direction==='Кладка'?'Оставшаяся кладка':direction,null,works,0));
  const groups=new Map;for(const t of works){const v=t.after||t.before||t,loc=[v.building,v.block?(String(v.block).startsWith('Блок')?v.block:'Блок '+v.block):'',v.reservoir,v.floor&&v.floor!=='Кровля'?(v.floor==='-1'?'Подвал':/^\d+$/.test(v.floor)?'Этаж '+v.floor:v.floor):''].filter(Boolean).join(' · ')||'Работы';if(!groups.has(loc))groups.set(loc,[]);groups.get(loc).push(t);}
  for(const [loc,items] of groups){const id=dirId+'-'+loc;result.push(group(id,loc,dirId,items,1));for(const t of items){const v=t.after||t.before||t;result.push({...t,parent:id,context:v.part||'',direction,reportLevel:2});}}
 }
 return result;
}
function combinedPlan(rows,start,end,paper,span,mode,targetPages,o,planner){
 const clean=combinedRows(rows,o.combinedMetricRows||rows),sets=o.combinedSplit!==false?[clean.filter(t=>t.direction!=='Инж.здания'),clean.filter(t=>t.direction==='Инж.здания')]:[clean],out=[];
 for(const batch of sets){if(!batch.some(t=>!t.summary))continue;const engineering=batch.every(t=>t.direction==='Инж.здания'),title=o.combinedSplit===false?o.title:engineering?'Инж.здания':batch.some(t=>t.direction==='Кровля')&&batch.some(t=>t.direction==='Кладка')?'Кровля и оставшаяся кладка':batch[0].direction==='Кладка'?'Оставшаяся кладка':'Кровля';const pages=planner(batch,start,end,paper,span,mode,targetPages,{...o,_combinedBatch:true,sectionBreaks:false});out.push(...pages.map(p=>({...p,combinedTitle:title,combinedEngineering:engineering,combinedSplit:o.combinedSplit!==false})));}
 return out;
}
function combinedPageOptions(p,o){if(!isCombinedPrint(o))return o;const rows=o.combinedMetricRows||[],selected=p.combinedSplit?rows.filter(t=>((t.after||t.before||t).direction==='Инж.здания')===p.combinedEngineering):rows;return {...o,title:p.combinedTitle||o.title,metrics:selected.length?metrics(selected,{...o.metricHistory,asOf:o.today}):o.metrics};}
function isReadableMockup(o){return (o.profile==='mockup-block2'&&o.mockupReadable===true||isCombinedPrint(o))&&(!o.mode||o.mode==='gantt');}
function mockupFontSize(o){const n=Number(o.mockupFontSize);return [9,10,11,12].includes(n)?n:9;}
function mockupPart(t,by){const seen=new Set;for(let row=t;row&&!seen.has(row.id);row=by.get(row.parent)){seen.add(row.id);if(row.summary&&/^(Номер\s|Коридор(?:\s|$))/i.test(row.name||''))return 'rooms';}return 'supply';}
function markContinuations(pages){const by=new Map(pages.flatMap(p=>p.rows).filter(t=>t.id).map(t=>[t.id,t])),seenByPeriod=new Map;return pages.map(p=>{const key=String(p.start)+'|'+String(p.end);if(!seenByPeriod.has(key))seenByPeriod.set(key,new Set);const seen=seenByPeriod.get(key),rows=p.rows.map(t=>t.summary?{...t,continued:seen.has(t.id)}:t);for(const t of rows)if(!t.summary){const visited=new Set;for(let parent=by.get(t.parent);parent&&!visited.has(parent.id);parent=by.get(parent.parent)){visited.add(parent.id);seen.add(parent.id);}}return {...p,rows};});}
function readableMockupPlan(rows,start,end,paper,span,o){
 const a=day(start),b=day(end);if(!Number.isFinite(a+b)||b<a||b-a>730*DAY)throw Error('Выберите период от 1 до 730 дней.');if(!rows.length)throw Error('В выборке нет строк для печати.');
 const by=new Map(rows.map(t=>[t.id,t])),font=mockupFontSize(o),nameWidth=timelineColumns(o).find(c=>c[0]==='name')[1],chars=Math.max(12,(sheetSize(paper,o.orientation).width-6)*nameWidth/100/(font*.3528*.49)),budget=o.mockupBodyBudgetMM||sheetSize(paper,o.orientation).height-(paper==='A4'?37:39),height=t=>o.mockupRowHeights?.get(t.id)||Math.max(4.2,Math.ceil(String(t.name||'').length/chars)*font*.3528*1.12+.7),ancestors=t=>{const result=[],seen=new Set;for(let v=by.get(t.parent);v&&!seen.has(v.id);v=by.get(v.parent)){seen.add(v.id);result.unshift({...v,continued:true});}return result;};
 let chunks=[],chunk=[],used=0;
 const flush=()=>{if(chunk.some(t=>!t.summary)){chunks.push(chunk);chunk=[];used=0;}};
 for(let i=0;i<rows.length;i++){const t=rows[i],next=rows[i+1],need=height(t)+(t.summary&&next?height(next):0);if(chunk.length&&(used+need>budget||o.sectionBreaks&&t.summary&&chunk.some(x=>!x.summary))){flush();if(!t.summary){chunk=ancestors(t);used=chunk.reduce((n,t)=>n+height(t),0);}}chunk.push(t);used+=height(t);}
 if(chunk.some(t=>!t.summary))chunks.push(chunk);
 const split=rows.findIndex(t=>t.summary&&mockupPart(t,by)==='rooms'),total=xs=>xs.reduce((n,t)=>n+height(t),0);
 if(!o.sectionBreaks&&split>0&&rows.slice(split).some(t=>!t.summary)&&total(rows.slice(0,split))<=budget&&total(rows.slice(split))<=budget)chunks=[rows.slice(0,split),rows.slice(split)];
 const days=o.showGantt===false?Math.round((b-a)/DAY)+1:span||Math.round((b-a)/DAY)+1,pages=[];for(let d=a;d<=b;d+=days*DAY)for(const rs of chunks){const parts=new Set(rs.filter(t=>!t.summary).map(t=>mockupPart(t,by))),subtitle=parts.size>1?'Поставки, общие работы и номера':parts.has('rooms')?'Номера и коридор':'Поставки, мебель и фасадные работы';pages.push({start:d,end:Math.min(b,d+(days-1)*DAY),rows:rs,subtitle:isCombinedPrint(o)?'':subtitle});}return markContinuations(pages);
}
function repaginateMockup(document,rows,o){
 clearAutoSpacing(document.getElementById('printRoot'));
 const root=document.getElementById('printRoot');if(!isReadableMockup(o)||o.layout==='fit')return root.querySelectorAll('.report-page').length;
 let count=0;
 for(let pass=0;pass<3;pass++){
  const pages=[...root.querySelectorAll('.report-page:not(.report-critical-appendix)')],heights=new Map;let budget=Infinity;
  for(const page of pages){const unit=page.offsetWidth/sheetSize(page.dataset.paper,o.orientation).width;if(!unit)continue;const outer=['header','.report-compact-status','.report-subtitle','.report-legend','footer','.report-metrics'].reduce((sum,k)=>{const el=page.querySelector(k);if(!el)return sum;const cs=document.defaultView.getComputedStyle(el);return sum+el.getBoundingClientRect().height+(k==='footer'?0:parseFloat(cs.marginTop)||0)+(parseFloat(cs.marginBottom)||0);},0),head=page.querySelector('thead').getBoundingClientRect().height;budget=Math.min(budget,(sheetSize(page.dataset.paper,o.orientation).height-6)-(outer+head)/unit-3);for(const tr of page.querySelectorAll('tbody tr'))heights.set(tr.dataset.reportId,Math.max(heights.get(tr.dataset.reportId)||0,tr.getBoundingClientRect().height/unit));}
  if(!Number.isFinite(budget))return root.querySelectorAll('.report-page').length;
  const planned=plan(rows,o.start,o.end,o.paper,o.span,o.mode,0,{...o,mockupRowHeights:heights,mockupBodyBudgetMM:budget}),signature=ps=>ps.map(p=>p.rows.map(t=>t.id+(t.continued?'~':'')).join(',')).join('|'),current=pages.map(p=>({rows:[...p.querySelectorAll('tbody tr')].map(tr=>({id:tr.dataset.reportId,continued:tr.dataset.continued==='1'}))}));count=planned.length;
  if(signature(current)===signature(planned))break;
  replacePages(root,scheduleReport(planned,o).markup);
 }
 return count+root.querySelectorAll('.report-critical-appendix').length;
}
function plan(rows,start,end,paper='A3',span,mode='gantt',targetPages=0,o={}){if(isCombinedPrint(o)&&!o._combinedBatch)return combinedPlan(rows,start,end,paper,span,mode,targetPages,o,plan);if(mode==='gantt'&&o.onlyWorkRows)rows=rows.filter(t=>!t.summary);if(isReadableMockup({...o,mode})&&o.layout!=='fit')return readableMockupPlan(rows,start,end,paper,span,{...o,mode});
 if(mode==='dynamics'&&o.layout==='readable'&&rootWindow().GPR_CUTS?.printPlan)return rootWindow().GPR_CUTS.printPlan(rows,start,end,paper,span,targetPages,o);
 const a=day(start),b=day(end);if(!Number.isFinite(a+b)||b<a||b-a>730*DAY)throw Error('Выберите период от 1 до 730 дней.');if(!rows.length)throw Error('В выборке нет строк для печати.');
 const book=o.orientation==='portrait',dimensions=sheetSize(paper,o.orientation),days=mode==='cut'||mode==='dynamics'||mode==='gantt'&&o.showGantt===false?Math.round((b-a)/DAY)+1:mode==='facts'&&o.layout==='readable'?Math.min(span||28,book?(paper==='A3'?18:10):paper==='A3'?28:14):span||(paper==='A3'?28:14),readable=o.layout==='readable',limit=(paper==='A3'?22:14)+(book?8:0),budget=dimensions.height-(paper==='A3'?87:book?88:74),chars=book?(paper==='A3'?36:25):paper==='A3'?48:34,chunks=[],by=new Map(rows.map(t=>[t.id,t]));let chunk=[],height=0,lastSection=null;
 const rowHeight=t=>Math.max(t.summary?8:9,o.showPredecessors?(t.reportPredecessors?.length||1)*4+3:0,o.showSuccessors?(t.reportSuccessors?.length||1)*4+3:0,Math.ceil(String(t.name||'').length/chars)*4+(t.context?Math.ceil(String(t.context).length/(chars+14))*3.2:0)+3);
 const ancestors=t=>{const out=[],seen=new Set;for(let v=by.get(t.parent);v&&!seen.has(v.id);v=by.get(v.parent)){out.unshift({...v,continued:true});seen.add(v.id);}return out;};
 const flush=()=>{if(chunk.some(t=>!t.summary)){chunks.push(chunk);chunk=[];height=0;}};
 for(let i=0;i<rows.length;i++){const t=rows[i],next=rows[i+1],sectionBreak=o.sectionBreaks&&t.sectionKey&&lastSection&&t.sectionKey!==lastSection,need=rowHeight(t)+(t.summary&&next?rowHeight(next):0);
  if(chunk.length&&(sectionBreak||chunk.length>=limit||height+need>budget)){flush();if(!t.summary){chunk=ancestors(t);height=chunk.reduce((n,t)=>n+rowHeight(t),0);}}
  chunk.push(t);height+=rowHeight(t);if(t.sectionKey)lastSection=t.sectionKey;
 }
 if(chunk.length){if(chunk.some(t=>!t.summary))chunks.push(chunk);else if(chunks.length)chunks.at(-1).push(...chunk);else chunks.push(chunk);}
 if(targetPages&&!readable){const leaves=rows.some(t=>!t.summary)?rows.filter(t=>!t.summary):rows,n=Math.min(leaves.length||1,Math.max(1,Math.floor(targetPages)));chunks.length=0;for(let i=0;i<n;i++){const part=leaves.slice(Math.floor(i*leaves.length/n),Math.floor((i+1)*leaves.length/n)),keep=new Set(part.map(t=>t.id));for(const t of part)for(const a of ancestors(t))keep.add(a.id);chunks.push(rows.filter(t=>keep.has(t.id)).map(t=>t.summary?{...t,continued:i>0}:t));}}
 const pages=[];for(let d=a;d<=b;d+=days*DAY)for(const chunk of chunks)pages.push({start:d,end:Math.min(b,d+(days-1)*DAY),rows:chunk});return markContinuations(pages);
}
function progressValue(t,asOf){
 if(!t.summary&&t.status==='completed')return 100;
 if(t.progress!=null&&typeof t.progress!=='object'){const n=parseFloat(String(t.progress).replace(',','.'));if(Number.isFinite(n))return Math.max(0,Math.min(100,n));}
 if(t.progressKnown===false&&!(+t.vol>0&&t.progressMode!=='percent'))return 0;
 if(t.factProgressOpening&&asOf<t.factProgressOpening.from)return +t.factProgressOpening.percent||0;
 if(t.progressMode==='percent')return Math.max(0,Math.min(100,+(t.manualPercent??t.percent??0)));
 if(+t.vol>0){const done=(+t.open||0)+Object.entries(t.facts||{}).filter(([d])=>!asOf||d<=asOf).reduce((n,[,q])=>n+(+q||0),0);return Math.max(0,Math.min(100,100*done/t.vol));}
 return t.closed||t.actualFinish?100:Math.max(0,Math.min(100,+t.percent||0));
}
function metrics(rows,o={}){const works=[...new Map(rows.filter(t=>!t.summary&&!t.removed&&!t.milestone&&!t.ms).map(t=>t.after?({...t,...t.after,baseStart:t.base?.start,baseFinish:t.base?.finish}):t).map(t=>[t.id,t])).values()],weights=new Map(works.map(t=>[t.id,Math.max(1,delta(t.baseFinish,t.baseStart)==null?(+t.duration||+t.dur||1):delta(t.baseFinish,t.baseStart)+1)])),weight=[...weights.values()].reduce((a,b)=>a+b,0),progress=weight?works.reduce((n,t)=>n+progressValue(t,o.asOf)*weights.get(t.id),0)/weight:null,finish=works.map(t=>t.finish).filter(Boolean).sort().at(-1)||null,base=works.map(t=>t.baseFinish).filter(Boolean).sort().at(-1)||null;
 let change=null,coverage=0;if(Array.isArray(o.previous)){const before=new Map(o.previous.map(t=>[t.id,t]));if(works.length&&works.every(t=>before.has(t.id))){change=works.reduce((n,t)=>n+(progressValue(t,o.asOf)-progressValue(before.get(t.id),o.previousDay))*weights.get(t.id),0)/weight;coverage=works.length;}}
 return {progress,change:change==null?null:Math.round(change*10)/10,coverage,count:works.length,late:works.filter(t=>delta(t.finish,t.baseFinish)>0).length,finish,shift:delta(finish,base),previousDay:o.previousDay,asOf:o.asOf};
}
function metricsHtml(m,cls='report-metrics'){if(!m)return '';const nf=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:1}),signed=n=>(n>0?'+':'')+nf(n);return `<div class="${cls}"><div title="Готовность полного состава выбранных работ с весом по базовой длительности. Период показа и скрытие завершённых не меняют итог. Пустые проценты = 0; сводные строки и вехи не учитываются."><small>Готовность</small><strong>${m.progress==null?'—':nf(m.progress)+'%'}</strong></div><div title="Одинаковый состав работ и веса на обе даты; если прежнее состояние отсутствует или состав изменился, прирост не вычисляется."><small>За период${m.previousDay?' · '+fmt(day(m.previousDay)).slice(0,5)+' → '+fmt(day(m.asOf)).slice(0,5):''}</small><strong class="${m.change>0?'report-early':m.change<0?'report-late':''}">${m.change==null?'Нет данных':signed(m.change)+' п.п.'}</strong></div><div><small>Позже базы</small><strong class="${m.late?'report-late':''}">${m.late} из ${m.count} работ</strong></div><div><small>Окончание</small><strong>${m.finish?fmt(day(m.finish)):'—'}</strong><small>${m.shift==null?'База не задана':(m.shift>0?'+':'')+m.shift+' дн. к базе'}</small></div></div>`;}
function sectionRows(rows,sourceRows=rows){const sections=new Map;for(const t of sourceRows)if(!t.summary){if(!sections.has(t.sectionKey))sections.set(t.sectionKey,[]);sections.get(t.sectionKey).push(t);}const result=[];let last=null;for(const t of rows){if(t.summary)continue;if(t.sectionKey&&t.sectionKey!==last){const children=sections.get(t.sectionKey)||[],m=metrics(children),groupProgress=children.length?children.reduce((sum,x)=>sum+progressValue(x),0)/children.length:0,mins=k=>children.map(x=>x[k]).filter(Boolean).sort()[0]||null;result.push({id:'print-section-'+t.sectionKey,name:t.sectionTitle||t.sectionKey,summary:true,sectionKey:t.sectionKey,start:mins('start'),finish:m.finish,baseStart:mins('baseStart'),baseFinish:children.map(x=>x.baseFinish).filter(Boolean).sort().at(-1)||null,progress:groupProgress.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%'});last=t.sectionKey;}result.push({...t,parent:t.sectionKey?'print-section-'+t.sectionKey:t.parent});}return result;}
const locationOrder=new Intl.Collator('ru',{numeric:true});
function floorOrder(a,b){
 const fa=a.floor,fb=b.floor;
 return fa!==''&&fb!==''&&fa!=null&&fb!=null&&Number.isFinite(+fa)&&Number.isFinite(+fb)
  ?Number(fa)-Number(fb):locationOrder.compare(fa??'',fb??'');
}
function finishingRows(rows,o,fullSections){
 const byBlock=o.finishingView==='blocks',sections=new Map();
 for(const t of rows){
  if(t.summary)continue;
  const title=(byBlock?t.blockTitle:t.sectionTitle)||'Без расположения';
  const key=byBlock?title:t.sectionKey||title;
  if(!sections.has(key))sections.set(key,[]);
  sections.get(key).push({...t,sectionKey:key,sectionTitle:title,
   context:byBlock?[t.floorTitle,t.context].filter(Boolean).join(' · '):t.context,
   printFloor:byBlock?t.floorTitle:undefined});
 }
 const groups=[...sections];
 if(byBlock)groups.sort(([a],[b])=>locationOrder.compare(a,b));
 const list=groups.flatMap(([,works])=>byBlock?works.sort((a,b)=>floorOrder(a,b)||
  String(a.start||'9999').localeCompare(String(b.start||'9999'))):works);
 const result=sectionRows(list,byBlock?list:fullSections||list);
 return result.map(t=>{
  if(!t.summary)return t;
  if(!o.finishingSectionDates)return {...t,start:null,finish:null,baseStart:null,baseFinish:null,sectionDatesHidden:true};
  const works=sections.get(t.sectionKey);
  const dates=key=>works.map(work=>work[key]).filter(Boolean).sort();
  return {...t,start:dates('start')[0]||null,finish:dates('finish').at(-1)||null,
   baseStart:dates('baseStart')[0]||null,baseFinish:dates('baseFinish').at(-1)||null};
 });
}
function nameHtml(t,o){if(t.summary)return `<b>${esc(t.name)}${t.continued?' · продолжение':''}</b>`;const show=o.showTaskNames!==false,zone=show?((o.showContext===false||o.compactWorkNames&&o.showContext===undefined)?t.printFloor:t.context):(t.zone||t.context||'Зона не указана');return `${show?`<b class="report-task-name">${esc(t.name)}</b>`:''}${zone?`<strong class="report-zone">${esc(zone)}</strong>`:''}`;}


function dependencyColumns(o){return [...(o.showTaskNumbers!==false?[{key:'number',label:'№',width:3}]:[]),...(o.showPredecessors?[{key:'predecessors',label:'Предшественники',width:8}]:[]),...(o.showSuccessors?[{key:'successors',label:'Последователи',width:8}]:[])];}
function dependencyRows(rows,source=rows){
 const merged=new Map;for(const t of [...source,...rows])merged.set(t.id,{...merged.get(t.id),...t});const all=[...merged.values()],by=new Map(all.map(t=>[t.id,t])),used=new Set(all.map(t=>String(t.num??'')).filter(Boolean)),numbers=new Map;let next=1;
 for(const t of all){if(t.summary)continue;let n=t.num;if(n==null||n===''){while(used.has(String(next)))next++;n=next++;used.add(String(n));}numbers.set(t.id,String(n));}
 const successors=new Map;for(const t of all)if(!t.summary)for(const pred of t.preds||[]){if(!successors.has(pred.id))successors.set(pred.id,[]);successors.get(pred.id).push({...pred,id:t.id});}
 const labels=links=>links.map(link=>{const target=by.get(link.id),number=numbers.get(link.id),type=({'ОН':'FS','НН':'SS','ОО':'FF','НО':'SF'})[link.type]||link.type||'FS',lag=+link.lag||0;return {text:(number?'№ '+number:(target?.name||link.label||'Работа отсутствует'))+' · '+type+(lag?' '+(lag>0?'+':'')+lag.toLocaleString('ru-RU')+' дн.':''),name:target?.name||link.label||''};});
 return rows.map(t=>({...t,reportNumber:numbers.get(t.id)||'',reportPredecessors:t.summary?[]:labels(by.get(t.id)?.preds||t.preds||[]),reportSuccessors:t.summary?[]:labels(successors.get(t.id)||[])}));
}
function dependencyCell(t,key){return `<td class="report-dependency report-${key}">${key==='number'?esc(t.reportNumber||''):t.summary?'':(key==='predecessors'?t.reportPredecessors:t.reportSuccessors)?.map(link=>`<span title="${esc(link.name)}">${esc(link.text)}</span>`).join('')||'—'}</td>`;}
function pageFooter(legend,page,total){
 return `<div class="report-legend">${legend}</div><footer class="report-page-footer"><span>Лист ${page} из ${total}</span></footer>`;
}
function dependencyLegend(o){return o.showPredecessors||o.showSuccessors?' · Связи: № работы · FS — окончание → начало; SS — начало → начало; FF — окончание → окончание; SF — начало → окончание; +/− дн. — лаг.':'';}
function overallProgressHtml(o){if(isReadableMockup(o)){const n=o.metrics?.progress;return `<div class="report-compact-status">${o.showOverallProgress?`Общая готовность <b>${n==null?'—':Number(n).toLocaleString('ru-RU',{maximumFractionDigits:1})+'%'}</b> · `:''}Состояние на ${esc(o.date)}</div>`;}if(!o.showOverallProgress||!o.metrics)return '';const value=o.metrics.progress,n=value==null?'—':Number(value).toLocaleString('ru-RU',{maximumFractionDigits:1})+'%';return `<div class="report-overall-progress"><div><small>Общая готовность</small><strong>${n}</strong><span class="report-progress-track"><i style="width:${value==null?0:Math.max(0,Math.min(100,value))}%"></i></span></div><span>По всем работам выбранного графика</span></div>`;}
function reportMetricsHtml(o){if(!o.showMetrics)return '';const h=metricsHtml(o.metrics);return o.showOverallProgress?h.replace(/<div title="Готовность полного состава[\s\S]*?<\/div>/,'').replace('class="report-metrics"','class="report-metrics report-metrics-without-progress"'):h;}
function barThickness(o){const n=Number(o.barThickness??2);return Number.isFinite(n)?Math.max(1,Math.min(3,n)):2;}
function fittedBarThickness(requested,minRowHeightMM){return Math.min(requested,Math.max(.35,minRowHeightMM-.9));}
function fitBarThickness(document){
 const root=document.getElementById('printRoot');
 const main={pages:[],minRowHeight:Infinity},appendix={pages:[],minRowHeight:Infinity};
 for(const page of root.querySelectorAll('.report-fixed-bars')){
  const group=page.classList.contains('report-critical-appendix')?appendix:main;
  group.pages.push(page);
  const unit=page.offsetWidth/sheetSize(page.dataset.paper,root.dataset.orientation).width;
  if(!unit)continue;
  for(const cell of page.querySelectorAll('td.report-grid')){
   if(cell.querySelector('.report-bar'))group.minRowHeight=Math.min(group.minRowHeight,cell.getBoundingClientRect().height/unit);
  }
 }
 for(const {pages,minRowHeight} of [main,appendix]){
  for(const page of pages){
   const height=fittedBarThickness(barThickness(page.dataset),minRowHeight);
   page.style.setProperty('--report-bar-render-height',height+'mm');
  }
 }
}
function ganttWidth(o){const n=Number(o.ganttWidth);return o.ganttWidth==null||o.ganttWidth===''||!Number.isFinite(n)?null:Math.max(20,Math.min(65,n));}
const contractorWidth=10;
function contractorCell(t){return `<td class="report-contractor">${t.summary?'':esc(t.contractor||'')}</td>`;}
const commentWidth=14;
function commentCell(t){return `<td class="report-comment">${t.summary?'':esc(t.comment??t.note??'')}</td>`;}
function barProgressInTable(o){
 return isReadableMockup(o)&&o.showGantt!==false&&o.showBarProgress!==false&&(o.showLinks||o.showCriticalPath);
}
function showsProgress(o){return o.showProgress!==false||barProgressInTable(o);}
function timelineColumns(o){
 const deps=dependencyColumns(o),font=isReadableMockup(o)?mockupFontSize(o):9,pxPerChar=font*.3528*.56;
 const columns=[
  ...(deps.some(c=>c.key==='number')?[['number',3,5]]:[]),
  ['name',isReadableMockup(o)?30:26,11],
  ...(o.showContractor?[['contractor',contractorWidth,8]]:[]),
  ...(o.showComment?[['comment',commentWidth,8]]:[]),
  ...(showsProgress(o)?[['progress',o.progressHasQuantity?7:isReadableMockup(o)?5:4,6]]:[]),
  ...(o.showQuantity?[['quantity',8,8]]:[]),
  ...(o.showDuration!==false?[['duration',isReadableMockup(o)?3.6:3,4]]:[]),
  ...dateColumns(o).map(c=>[c.key,c.width,c.key.endsWith('Dates')?13:8]),
  ...(o.showShift!==false?[['shift',4,7]]:[]),
  ...deps.filter(c=>c.key!=='number').map(c=>[c.key,c.width,9])
 ];
 const pageWidth=sheetSize(o.paper,o.orientation).width-6;
 const fixed=new Set(['number','progress','duration','start','finish','baseStart','baseFinish']);
 const cols=columns.map(([key,weight,chars])=>({key,weight,min:100*(2+chars*pxPerChar)/pageWidth}));
 const totalWeight=cols.reduce((sum,c)=>sum+c.weight,0),minWidth=cols.reduce((sum,c)=>sum+c.min,0);
 const calendar=o.showGantt===false?0:Math.min(ganttWidth(o)??Math.max(20,Math.min(65,100-totalWeight)),
  Math.max(20,100-minWidth));
 let available=100-calendar,weight=totalWeight;
 if(minWidth>available){
  const strict=cols.reduce((sum,c)=>sum+(fixed.has(c.key)?c.min:0),0);
  const wrapped=minWidth-strict;
  const scale=wrapped?Math.max(.3,(available-strict)/wrapped):1;
  for(const col of cols)if(!fixed.has(col.key))col.min*=scale;
  const reduced=cols.reduce((sum,c)=>sum+c.min,0);
  if(reduced>available)for(const col of cols)col.min*=available/reduced;
 }
 // Reserve space for short values first, then share remaining width by column weight.
 for(const col of [...cols].sort((a,b)=>b.min/b.weight-a.min/a.weight)){
  if(col.weight*available>=col.min*weight)break;
  col.width=col.min;available-=col.width;weight-=col.weight;
 }
 return [...cols.map(c=>[c.key,c.width??(weight?c.weight*available/weight:c.min)]),
  ...(calendar?[['calendar',calendar]]:[])];
}

function dateColumns(o){const split=o.dateLayout==='separate';return [...(o.showCurrent!==false?(split?[{key:'start',label:'Текущее начало',width:7,plan:'current'},{key:'finish',label:'Текущее окончание',width:7,plan:'current'}]:[{key:'currentDates',label:'Текущие сроки',width:isReadableMockup(o)?13:10,plan:'current'}]):[]),...(o.showBaseline!==false?(split?[{key:'baseStart',label:'Базовое начало',width:7,plan:'base'},{key:'baseFinish',label:'Базовое окончание',width:7,plan:'base'}]:[{key:'baseDates',label:'Базовые сроки',width:isReadableMockup(o)?13:10,plan:'base'}]):[])];}
function mockupColumns(o){return timelineColumns(o).map(([key,width])=>`<col data-column="${key}" style="width:${width}%">`).join('');}
const heading=(title,cls='')=>`<th class="${cls}"><span class="report-column-title">${title}</span></th>`;
function mockupHeaders(o){return (dependencyColumns(o).some(c=>c.key==='number')?heading('№'):'')+heading(o.showTaskNames===false?'Зона / расположение':'Работа / группа')+(o.showContractor?heading('Подрядчик'):'')+(o.showComment?heading('Комментарий'):'')+(showsProgress(o)?heading('Готово, %'):'')+(o.showQuantity?heading('Выполнено / объём'):'')+(o.showDuration!==false?heading('Дней'):'')+dateColumns(o).map(c=>heading(c.label,'report-'+c.plan+'-heading')).join('')+(o.showShift!==false?heading('Сдвиг, дн.'):'')+dependencyColumns(o).filter(c=>c.key!=='number').map(c=>heading(c.label)).join('');}
function delta(a,b){const n=a&&b?(day(a)-day(b))/DAY:null;return Number.isFinite(n)?n:null;}
function shiftCell(n,sourceSign=false){if(sourceSign)n=n==null?null:-n;return `<td class="report-shift ${(sourceSign?n<0:n>0)?'report-late':(sourceSign?n>0:n<0)?'report-early':''}">${n===null?'—':(n>0?'+':'')+n+' дн.'}</td>`;}
function dateCell(t,c,o={}){if(t.sectionDatesHidden)return '<td class="report-dates"></td>';const short=s=>s?(fmt(day(s)).replace(/\d{4}$/,y=>y.slice(-2))):'—',range=c.key.endsWith('Dates'),a=c.plan==='base'?t.baseStart:t.start,b=c.plan==='base'?t.baseFinish:t.finish,text=range?(a||b?short(a)+' — '+short(b):'—'):short(t[c.key]);return `<td class="report-dates report-${c.plan==='base'?'base':'current'}-column report-date-${range?'range':'single'}"><span class="report-${c.plan==='base'?'base':'current'}-dates">${text}</span></td>`;}
function progressCell(t,o){
 const value=t.summary?t.progress??'—':t.progress==null||t.progress==='—'?'0%':t.progress;
 const amount=!t.summary&&t.progressQuantity&&!o.showQuantity
  ?` <span class="report-progress-quantity">${esc(t.quantity??'—')} ${esc(t.unit||'')}</span>`:'';
 return `<td class="report-progress"><span class="report-progress-value">${esc(value)}</span>${amount}</td>`;
}
function mockupCells(t,o){return `${showsProgress(o)?progressCell(t,o):''}${o.showQuantity?`<td class="report-quantity">${t.summary?'':esc(t.quantity??'—')+' '+esc(t.unit||'')}</td>`:''}${o.showDuration!==false?`<td class="report-duration">${esc(t.duration??'—')}</td>`:''}${dateColumns(o).map(c=>dateCell(t,c,o)).join('')}${o.showShift!==false?(t.sectionDatesHidden?'<td class="report-shift"></td>':shiftCell(delta(t.finish,t.baseFinish),isCombinedPrint(o))):''}${dependencyColumns(o).filter(c=>c.key!=='number').map(c=>dependencyCell(t,c.key)).join('')}`;}
function finishingCalendarFont(o){return Math.max(6,Math.min(11,Number(o.calendarFont)||9));}
function calendarScale(start,end,o){
 const count=Math.round((end-start)/DAY)+1,calendarWidth=(sheetSize(o.paper,o.orientation).width-6)*(o.compactWorkNames?timelineColumns(o).at(-1)[1]/100:(39-(o.showContractor?contractorWidth:0)-(o.showComment?commentWidth:0))/100),dayWidth=calendarWidth/count;
 const detail=o.calendarDetail&&o.calendarDetail!=='auto'?o.calendarDetail:dayWidth>=(o.finishingGantt?finishingCalendarFont(o)*.53:4)?'day':dayWidth*7>=(o.finishingGantt?finishingCalendarFont(o)*.9:7)?'week':'month';let days='',months='';
 const statusDay=day(o.today);
 for(let i=0;i<count;i++){const n=start+i*DAY,d=new Date(n),first=i===0||d.getUTCDate()===1,next=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1),monthDays=Math.min(count-i,(next-n)/DAY);
  if(first)months+=`<span style="left:${100*i/count}%;width:${100*monthDays/count}%">${esc(d.toLocaleDateString('ru-RU',{month:'short',year:'numeric',timeZone:'UTC'}))}</span>`;
  if(detail==='day'||detail==='week'&&(i===0||d.getUTCDay()===1)||detail==='month'&&first){const span=detail==='day'?1:detail==='week'?Math.min(count-i,i===0?(8-(d.getUTCDay()||7)):7):monthDays,label=detail==='day'?d.getUTCDate():detail==='week'?(span<3?String(d.getUTCDate()):String(d.getUTCDate()).padStart(2,'0')+'.'+String(d.getUTCMonth()+1).padStart(2,'0')):'01–'+new Date(next-DAY).getUTCDate();days+=`<span class="report-day${d.getUTCDay()===0?' report-sunday-date':''}${detail==='day'&&n===statusDay?' report-day-current':''}" style="left:${100*i/count}%;width:${100*span/count}%">${label}${detail==='day'?`<small>${['вс','пн','вт','ср','чт','пт','сб'][d.getUTCDay()]}</small>`:''}</span>`;}
 }
 const offset=(statusDay-start)/DAY;
 if(detail!=='day'&&offset>=0&&offset<count)days+=`<i class="report-today" style="left:${100*(offset+.5)/count}%" title="Состояние на ${fmt(statusDay)}"></i>`;
 return {days,months,detail};
}
function calendarArtwork(start,end,o,id){
 const count=Math.round((end-start)/DAY)+1;let shapes='',lines=0,sundays=0;
 for(let i=0;i<count;i++){const d=new Date(start+i*DAY),x=1000*i/count,major=d.getUTCDate()===1;
  if(d.getUTCDay()===0){sundays++;shapes+=`<rect x="${x}" y="0" width="${1000/count}" height="10" fill="#dc2626" fill-opacity=".075"/>`;}
  if(i&&o.showGrid!==false&&(major||o.gridDetail==='day'||o.gridDetail!=='month'&&(o.gridDetail==='week'||(!o.gridDetail||o.gridDetail==='auto')&&count>35?d.getUTCDay()===1:true))){lines++;shapes+=`<line class="report-gridline${major?' report-month-line':''}" x1="${x}" x2="${x}" y1="0" y2="10" stroke="${major?'#8aa0b8':'#ccd7e3'}" stroke-width="${major?.75:.4}"/>`;}
 }
 const offset=(day(o.today)-start)/DAY;if(offset>=0&&offset<count)shapes+=`<line x1="${1000*(offset+.5)/count}" x2="${1000*(offset+.5)/count}" y1="0" y2="10" stroke="#cf3030" stroke-width=".4mm" vector-effect="non-scaling-stroke"/>`;
 return {lines,sundays,defs:`<svg class="report-calendar-defs" aria-hidden="true" width="0" height="0"><defs><g id="${id}">${shapes}</g></defs></svg>`,cell:`<svg class="report-calendar-art" aria-hidden="true" viewBox="0 0 1000 10" preserveAspectRatio="none"><use href="#${id}"/></svg>`};
}
function resourceLabel(t,o){
 if(t.summary||t.milestone)return '';
 const name=o.showResourceName?String(t.resourceName??'').trim():'';
 const people=Number(t.people);
 const count=o.showPeople&&Number.isInteger(people)&&people>0?people+' чел.':'';
 return [name,count].filter(Boolean).join(' · ');
}
function fitResourceLabels(root){
 const labels=[...root.querySelectorAll('.report-resource-label')];
 for(const label of labels){
  const grid=label.parentElement,bar=grid.querySelector('.report-bar');
  bar.classList.remove('report-bar-labelled');
  grid.style.removeProperty('--resource-height');
  label.classList.remove('report-resource-inside','report-resource-above');
  label.style.removeProperty('left');label.style.removeProperty('top');
 }
 for(const label of labels){
  const grid=label.parentElement,bar=grid.querySelector('.report-bar'),bounds=grid.getBoundingClientRect();
  const scale=bounds.width/grid.clientWidth||1,ink=label.getBoundingClientRect();
  const width=Math.min(grid.clientWidth-4,label.scrollWidth+2),height=ink.height/scale;
  const inside=bar.getBoundingClientRect().width/scale>=width+8&&grid.clientHeight>=height+8;
  if(inside){
   grid.style.setProperty('--resource-height',Math.max(bar.offsetHeight,height+3)+'px');
   bar.classList.add('report-bar-labelled');
  }
  const track=bar.getBoundingClientRect(),left=(track.left-bounds.left)/scale,top=(track.top-bounds.top)/scale;
  label.style.left=Math.max(2,Math.min(left+(inside?4:0),grid.clientWidth-width-2))+'px';
  label.style.top=Math.max(0,inside?top+(track.height/scale-height)/2:top-height-2)+'px';
  label.classList.add(inside?'report-resource-inside':'report-resource-above');
 }
}
function printHeading(options){
 return `<h1 data-auto-print-title="${esc(options.title)}">${esc(options.printTitleOverride??options.title)}</h1>`;
}
function linkAnchor(task,side){return day(side==='Н'?task?.start:task?.finish);}
function onPage(date,page){return date>=page.start&&date<=page.end;}
function criticalContinuations(pages,options){
 const edgeKey=rootWindow().GPR_CRITICAL_PATH?.edgeKey;
 const notes=pages.map(()=>new Map());
 if(!edgeKey||!options.criticalLinks?.size)return notes;
 const printed=pages.flatMap(page=>page.rows);
 const by=new Map([...(options.dependencyRows||[]),...printed].map(t=>[t.id,t]));
 const locations=new Map();
 pages.forEach((page,index)=>{
  for(const task of page.rows){
   if(!locations.has(task.id))locations.set(task.id,[]);
   locations.get(task.id).push({page,index});
  }
 });
 const add=(task,other,anchor,otherAnchor,outgoing)=>{
  const otherPages=locations.get(other.id)||[];
  const otherEnd=otherPages.find(({page})=>onPage(otherAnchor,page));
  for(const {page,index} of locations.get(task.id)||[]){
   if(!onPage(anchor,page)||otherPages.some(location=>location.index===index&&onPage(otherAnchor,page)))continue;
   const label=other.num!=null&&other.num!==''?'№ '+other.num:other.name||other.id;
   const location=otherEnd?'лист '+((otherEnd.page.combinedPageIndex??otherEnd.index)+1):!otherPages.length?'вне выборки':Number.isFinite(otherAnchor)?'вне периода, '+fmt(otherAnchor):'дата не задана';
   const text=outgoing?`→ ${label} · ${location}`:`← ${label} · ${location}`;
   if(!notes[index].has(task.id))notes[index].set(task.id,new Set());
   notes[index].get(task.id).add(text);
  }
 };
 for(const target of by.values()){
  for(const pred of target.preds||[]){
   if(!options.criticalLinks.has(edgeKey(pred.id,target.id,pred)))continue;
   const source=by.get(pred.id)||{id:pred.id,name:pred.label};
   const type=pred.type||'ОН',from=linkAnchor(source,type[0]),to=linkAnchor(target,type[1]);
   add(source,target,from,to,true);
   add(target,source,to,from,false);
  }
 }
 return notes;
}
function criticalNotes(notes){
 return [...notes||[]].map(note=>`<small class="report-critical-note">Крит. путь ${esc(note)}</small>`).join('');
}
function criticalAppendix(options){
 if(!options.criticalIds?.size)return null;
 const source=options.criticalSource||options.dependencyRows||[];
 const byId=new Map(source.map(t=>[t.id,t])),target=byId.get(options.criticalTarget);
 const context=t=>{
  if(t.criticalContext)return t.criticalContext;
  const path=[],seen=new Set([t.id]);
  for(let parent=byId.get(t.parent);parent&&!seen.has(parent.id);parent=byId.get(parent.parent)){
   seen.add(parent.id);path.unshift(parent.name);
  }
  return [...new Set([...path,t.context,t.zone].filter(Boolean))].join(' · ');
 };
 const rows=source.filter(t=>!t.summary&&options.criticalIds.has(t.id)&&calendarSpan(t.start,t.finish))
  .map(t=>({...t,context:context(t),milestone:!!(t.milestone??t.ms),preds:(t.preds||[]).filter(p=>
   options.criticalLinks?.has(rootWindow().GPR_CRITICAL_PATH?.edgeKey(p.id,t.id,p)))}))
  .sort((a,b)=>a.start.localeCompare(b.start)||a.finish.localeCompare(b.finish));
 if(!rows.length)return null;
 const start=rows[0].start,end=rows.map(t=>t.finish).sort().at(-1);
 return {rows,start,end,target:target?.name,stageMode:options.criticalStageMode,finish:target?.finish||options.criticalFinish||end};
}
function scheduleReport(pages,options){
 const appendix=options.showCriticalAppendix&&(!options.mode||options.mode==='gantt')?criticalAppendix(options):null;
 if(!appendix)return {markup:html(pages,options),count:pages.length};
 const o={mode:'gantt',title:'Критический путь',paper:options.paper,orientation:options.orientation,
  date:options.date,today:options.today,compactWorkNames:true,showContext:true,dateLayout:'separate',ganttWidth:55,
  showCurrent:true,showBaseline:false,showProgress:false,showDuration:false,showShift:false,
  showGantt:true,showCriticalPath:true,criticalIds:options.criticalIds,criticalLinks:options.criticalLinks,
  criticalAppendix:appendix,dependencyRows:options.criticalSource||options.dependencyRows,criticalScheduleTitle:options.printTitleOverride??options.title};
 const parts=[];
 for(let dayStart=day(appendix.start);dayStart<=day(appendix.end);dayStart+=730*DAY){
  const dayEnd=Math.min(day(appendix.end),dayStart+729*DAY);
  const rows=appendix.rows.filter(t=>day(t.start)<=dayEnd&&day(t.finish)>=dayStart);
  if(rows.length)parts.push(...plan(rows,new Date(dayStart).toISOString(),new Date(dayEnd).toISOString(),
   o.paper,Math.round((dayEnd-dayStart)/DAY)+1,o.mode,0,o));
 }
 const count=pages.length+parts.length;
 const numbered=(sheets,offset)=>sheets.map((p,i)=>({...p,combinedPageIndex:offset+i,combinedPageCount:count}));
 const main=html(numbered(pages,0),{...options,appendixPresent:true});
 return {markup:main+html(numbered(parts,pages.length),o),count};
}
function criticalAppendixHeader(p,o){
 const a=o.criticalAppendix;
 return `<header><div><span class="report-eyebrow">ПРИЛОЖЕНИЕ К ГРАФИКУ · <span data-critical-schedule-title>${esc(o.criticalScheduleTitle)}</span></span><h1>Критический путь</h1><div class="report-critical-target">${a.target?'Целевая веха · '+esc(a.target):a.stageMode?'Выбранные этапы':'Окончание графика'}</div></div><div class="report-period">${fmt(p.start)} — ${fmt(p.end)}<small>Прогноз завершения · ${fmt(day(a.finish))}</small></div></header>`;
}
function legendKey(kind,label){
 const marker=kind==='milestone'?'◆':'';
 return `<span class="report-legend-item"><i class="report-key ${kind}" aria-hidden="true">${marker}</i><span>${esc(label)}</span></span>`;
}
function workColorLegend(rows,options,showGantt){
 const categories=new Set(rows.filter(t=>!t.summary).map(t=>t.category));
 const keys=[];
 if(options.engineeringLegend||categories.has('row-finishing'))keys.push(legendKey('current','Отделка'));
 if(options.engineeringLegend||categories.has('row-engineering'))keys.push(legendKey('engineering','Инженерные системы'));
 if(categories.has('row-facade'))keys.push(legendKey('current','Фасад'));
 if(categories.has('row-glazing'))keys.push(legendKey('engineering','Светопрозрачные конструкции'));
 if(showGantt)return keys.length?keys.join(' '):legendKey('current','Текущий график');
 return keys.length?`<span class="report-legend-row-tint">${keys.join(' ')}</span>`:'';
}
function scheduleLegend(rows,options,showGantt){
 const milestone=legendKey('milestone','Веха');
 let legend;
 if(options.criticalAppendix){
  legend=legendKey('critical','Критическая работа')+' '+milestone;
 }else{
  const keys=[workColorLegend(rows,options,showGantt)];
  if(showGantt){
   if(options.showBaseline!==false)keys.push(legendKey('base','Базовый план'));
   keys.push(milestone);
   if(options.showCriticalPath&&rows.some(t=>options.criticalIds?.has(t.id)))keys.push(legendKey('critical','Критический путь'));
  }
  legend=keys.join(' ');
 }
 return legend+(showGantt?' · Тёмная часть полосы — выполнено.':'')+(isCombinedPrint(options)?' · Минус — отставание; плюс — опережение.':'')+esc(dependencyLegend(options));
}
function html(pages,options){if(isCombinedPrint(options)&&!options._combinedRender){
 const continuations=options.showGantt!==false&&options.showCriticalPath&&!options.appendixPresent?criticalContinuations(pages,options):[];
 return pages.map((p,i)=>html([{...p,combinedPageIndex:p.combinedPageIndex??i,combinedPageCount:p.combinedPageCount??pages.length}],{...combinedPageOptions(p,options),_combinedRender:true,criticalPageNotes:continuations[i]})).join('');
 }if(options.showTaskNumbers!==false||options.showPredecessors||options.showSuccessors||isReadableMockup(options)){const source=options.dependencyRows||pages.flatMap(p=>p.rows),by=new Map(dependencyRows(pages.flatMap(p=>p.rows),source).map(t=>[t.id,t]));pages=pages.map(p=>({...p,rows:p.rows.map(t=>({...t,reportNumber:by.get(t.id).reportNumber,reportPredecessors:by.get(t.id).reportPredecessors,reportSuccessors:by.get(t.id).reportSuccessors}))}));}if(options.mode==='facts')return factsHtml(pages,options);if(options.mode==='cut')return cutHtml(pages,options);if(options.mode==='dynamics')return rootWindow().GPR_CUTS.reportHtml(pages,options);const {date,paper='A3',context=''}=options,showGantt=options.showGantt!==false,critical=showGantt&&options.showCriticalPath,criticalArrows=critical&&!options.appendixPresent;
 const continuations=criticalArrows&&!options._combinedRender?criticalContinuations(pages,options):[];
 const groupIds=new Set(pages.flatMap(p=>p.rows.filter(t=>t.summary).map(t=>t.id)));
 const plainWidths=[29,...(options.showContractor?[contractorWidth]:[]),...(options.showComment?[commentWidth]:[]),5,22,5];
 if(showGantt)plainWidths.push(100-plainWidths.reduce((n,w)=>n+w,0));
 const plainTotal=plainWidths.reduce((n,w)=>n+w,0);
 return pages.map((p,localIndex)=>{const index=p.combinedPageIndex??localIndex,count=Math.round((p.end-p.start)/DAY)+1,{days,months,detail}=showGantt?calendarScale(p.start,p.end,options):{};
 const art=showGantt?calendarArtwork(p.start,p.end,options,'report-calendar-'+index):null;
 const bar=(s,f,cls,ms=false,progress=null)=>{
  const span=calendarSpan(s,f);if(!span)return '';
  const from=(span.start-p.start)/DAY,to=(span.end-p.start)/DAY;
  if(to<=0||from>=count)return '';
  if(ms)return `<i class="report-ms${cls.includes('report-critical')?' report-critical':''}" style="left:clamp(7px,${100*(from+.5)/count}%,calc(100% - 7px))">◆</i>`;
  const left=Math.max(0,from),right=Math.min(count,to);
  const completed=from+(to-from)*progress/100;
  const fill=Number.isFinite(progress)?`;--report-completed:${100*Math.max(0,Math.min(1,(completed-left)/(right-left)))}%`:'';
  return `<i class="${cls}" style="left:${left/count*100}%;width:${(right-left)/count*100}%${fill}"></i>`;
 };
 const barProgress=t=>{if(!isReadableMockup(options)||options.showBarProgress===false||barProgressInTable(options)||!t.start||!t.finish||day(t.finish)<p.start||day(t.start)>p.end)return '';const value=progressValue(t);if(value==null)return '';const end=Math.max(0,Math.min(100,(day(t.finish)-p.start+DAY)/(count*DAY)*100));return `<span class="report-bar-progress" style="left:clamp(0%,${end}%,calc(100% - 10mm))">${esc(value.toLocaleString('ru-RU',{maximumFractionDigits:1}))}%</span>`;};
 const notes=options.criticalPageNotes||continuations[localIndex];
 const body=p.rows.map(t=>{
  const groupClass=t.summary?'report-group '+((t.reportLevel??Number(groupIds.has(t.parent)))>0?'report-group-nested':'report-group-primary'):'';
  const label=t.start&&t.finish&&day(t.finish)>=day(t.start)&&day(t.finish)>=p.start&&day(t.start)<=p.end?resourceLabel(t,options):'';
  return `<tr data-report-id="${esc(t.id||'')}" data-continued="${t.continued?1:0}" class="${groupClass} ${esc(t.category||'')} ${isCombinedPrint(options)&&t.summary?'report-level-'+t.reportLevel:''}">${options.compactWorkNames&&options.showTaskNumbers!==false?dependencyCell(t,'number'):''}<td class="report-name">${nameHtml(t,options)}${criticalNotes(notes?.get(t.id))}${options.showLinks&&!options.compactWorkNames?linkNotes(t,p,index,pages):''}</td>${options.showContractor?contractorCell(t):''}${options.showComment?commentCell(t):''}${options.compactWorkNames?mockupCells(t,options):`<td>${esc(t.summary?t.progress??'—':t.progress==null||t.progress==='—'?'0%':t.progress)}</td><td class="report-dates"><span class="report-current-dates">${options.compactWorkNames?'Т:':'Текущий:'} ${t.start?(options.compactWorkNames?fmt(day(t.start)).replace(/\d{4}$/,y=>y.slice(-2)):fmt(day(t.start))):'—'} — ${t.finish?(options.compactWorkNames?fmt(day(t.finish)).replace(/\d{4}$/,y=>y.slice(-2)):fmt(day(t.finish))):'—'}</span>${t.baseStart?`<span class="report-base-dates">${options.compactWorkNames?'Б:':'База:'} ${options.compactWorkNames?fmt(day(t.baseStart)).replace(/\d{4}$/,y=>y.slice(-2)):fmt(day(t.baseStart))} — ${options.compactWorkNames?fmt(day(t.baseFinish)).replace(/\d{4}$/,y=>y.slice(-2)):fmt(day(t.baseFinish))}</span>`:''}</td><td>${esc(t.duration??'—')}</td>`}${showGantt?`<td class="report-grid" style="--days:${count};">${art.cell}${options.compactWorkNames&&options.showBaseline===false?'':bar(t.baseStart,t.baseFinish,'report-base')}${bar(t.start,t.finish,critical&&options.criticalIds?.has(t.id)?'report-bar report-critical':'report-bar',t.milestone,progressValue(t,options.today))}${label?`<span class="report-resource-label" title="${esc(label)}">${esc(label)}</span>`:''}${t.milestone?'':barProgress(t)}</td>`:''}</tr>`;
 }).join('');
 return `<section class="report-page ${options.criticalAppendix?'report-critical-appendix':''} ${options.finishingGantt?'report-finishing':''} ${isCombinedPrint(options)?'report-combined':''} ${options.compactWorkNames?'report-mockup':''} ${options.fixedBars!==false?'report-fixed-bars':''} ${isReadableMockup(options)?'report-readable-mockup'+(options.layout==='fit'?'':' report-protect-font'):''} ${options.hideHeader?'no-report-header':''}" data-bar-thickness="${barThickness(options)}" style="--report-bar-height:${barThickness(options)}mm${options.finishingGantt?';--finishing-calendar-font:'+finishingCalendarFont(options)+'pt':''}${isReadableMockup(options)?';--report-readable-font:'+mockupFontSize(options)+'pt':''}" data-page="${index}" data-start="${p.start}" data-end="${p.end}" data-days="${count}" data-calendar-detail="${detail||''}" data-paper="${paper}">${showGantt&&(options.showLinks||criticalArrows)?`<script type="application/json" class="report-deps">${JSON.stringify(p.rows.map(({id,start,finish,milestone,preds})=>({id,start,finish,milestone,preds:preds?.map(p=>({...p,critical:criticalArrows&&options.criticalLinks?.has(rootWindow().GPR_CRITICAL_PATH?.edgeKey(p.id,id,p))}))}))).replace(/</g,'\\u003c')}</script>`:''}${art?.defs||''}${options.criticalAppendix?criticalAppendixHeader(p,options):`<header><div><span class="report-eyebrow">ГРАФИК ПРОИЗВОДСТВА РАБОТ</span>${printHeading(options)}</div><div class="report-period">${isReadableMockup(options)?fmt(p.start).replace(/\d{4}$/,y=>y.slice(-2)):fmt(p.start)} — ${isReadableMockup(options)?fmt(p.end).replace(/\d{4}$/,y=>y.slice(-2)):fmt(p.end)}<small>Состояние на ${esc(date)}</small></div></header>`}${!options.criticalAppendix&&(options.showBaseline===false||context)?`<div class="report-meta">${[options.showBaseline===false?'Текущие сроки':'',esc(context)].filter(Boolean).join(' · ')}</div>`:''}${overallProgressHtml(options)}${isReadableMockup(options)&&p.subtitle?`<div class="report-subtitle">${esc(p.subtitle)}</div>`:''}${reportMetricsHtml(options)}<div class="report-calendar-wrap"><table class="report-table"><colgroup>${options.compactWorkNames?mockupColumns(options):plainWidths.map(w=>`<col style="width:${100*w/plainTotal}%">`).join('')}</colgroup><thead><tr>${options.compactWorkNames?mockupHeaders(options):`<th>${options.showTaskNames===false?'Зона / расположение':'Работа / местоположение'}</th>${options.showContractor?heading('Подрядчик'):''}${options.showComment?heading('Комментарий'):''}<th>Готово</th><th>Текущие сроки / база</th><th>Дней</th>`}${showGantt?`<th class="report-calendar"><div class="report-months">${months}</div><div class="report-days">${days}</div></th>`:''}</tr></thead><tbody>${body}</tbody></table></div>${pageFooter(scheduleLegend(p.rows,options,showGantt),(p.combinedPageIndex??index)+1,p.combinedPageCount??pages.length)}</section>`;}).join('');}
function factsHtml(pages,o){return pages.map((p,index)=>{const days=[];for(let d=p.start;d<=p.end;d+=DAY)days.push(new Date(d).toISOString().slice(0,10));const progress=o.showProgress!==false,qty=o.showQuantity!==false,deps=dependencyColumns(o),width=100-29-(o.showContractor?contractorWidth:0)-(o.showComment?commentWidth:0)-(progress?5:0)-(qty?10:0)-deps.reduce((n,c)=>n+c.width,0);return `<section class="report-page report-facts ${o.compactWorkNames?'report-mockup':''} ${o.showGrid===false?'no-calendar-grid':''} ${o.hideHeader?'no-report-header':''}" data-paper="${o.paper||'A3'}"><header><div><span class="report-eyebrow">ФАКТ ПО ДНЯМ</span>${printHeading(o)}</div><div class="report-period">${fmt(p.start)} — ${fmt(p.end)}<small>Готовность на ${esc(o.date)}</small></div></header><div class="report-meta">Дневные объёмы · исходное выполненное включено в итог</div>${overallProgressHtml(o)}${reportMetricsHtml(o)}<div class="report-calendar-wrap"><table class="report-table report-fact-table"><colgroup>${deps.filter(c=>c.key==='number').map(c=>`<col style="width:${c.width}%">`).join('')}<col style="width:29%">${o.showContractor?`<col style="width:${contractorWidth}%">`:''}${o.showComment?`<col style="width:${commentWidth}%">`:''}${progress?'<col style="width:5%">':''}${qty?'<col style="width:10%">':''}${deps.filter(c=>c.key!=='number').map(c=>`<col style="width:${c.width}%">`).join('')}${days.map(()=>`<col style="width:${width/days.length}%">`).join('')}</colgroup><thead><tr>${deps.filter(c=>c.key==='number').map(c=>heading(c.label)).join('')}${heading(o.showTaskNames===false?'Зона / расположение':'Работа / расположение')}${o.showContractor?heading('Подрядчик'):''}${o.showComment?heading('Комментарий'):''}${progress?heading('Готово, %'):''}${qty?heading('Выполнено / объём'):''}${deps.filter(c=>c.key!=='number').map(c=>heading(c.label)).join('')}${days.map(d=>`<th class="report-fact-day ${new Date(day(d)).getUTCDay()===0?'report-sunday-date':''}">${d.slice(8)}.${d.slice(5,7)}<small>${['вс','пн','вт','ср','чт','пт','сб'][new Date(day(d)).getUTCDay()]}</small></th>`).join('')}</tr></thead><tbody>${p.rows.map(t=>`<tr class="${t.summary?'report-group':''}">${deps.filter(c=>c.key==='number').map(c=>dependencyCell(t,c.key)).join('')}<td class="report-name">${nameHtml(t,o)}</td>${o.showContractor?contractorCell(t):''}${o.showComment?commentCell(t):''}${progress?`<td class="report-progress">${esc(t.summary?t.progress??'—':t.progress==null||t.progress==='—'?'0%':t.progress)}</td>`:''}${qty?`<td class="report-quantity">${t.summary?'':esc(t.quantity||'—')+' '+esc(t.unit||'')}</td>`:''}${deps.filter(c=>c.key!=='number').map(c=>dependencyCell(t,c.key)).join('')}${days.map(d=>`<td class="report-fact-day ${new Date(day(d)).getUTCDay()===0?'report-sunday-cell':''}">${t.summary?'':esc(t.facts?.[d]??'')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${pageFooter(`Календарная сетка · объём за день${esc(dependencyLegend(o))}`,(p.combinedPageIndex??index)+1,p.combinedPageCount??pages.length)}</section>`;}).join('');}
function linkNotes(t,page,index,pages){return (t.preds||[]).filter(p=>{const src=page.rows.find(x=>x.id===p.id);return !src||day(p.type[0]==='Н'?src.start:src.finish)<page.start||day(p.type[0]==='Н'?src.start:src.finish)>page.end;}).map(p=>{let n=pages.findIndex(q=>q.start===page.start&&q.rows.some(x=>x.id===p.id));if(n<0)n=pages.findIndex(q=>q.rows.some(x=>x.id===p.id));return `<small class="report-link-note">Связь: ${esc(p.label||p.id)} · ${esc(p.type)} · ${n===index?'за пределами периода':n<0?'вне выборки':'лист '+(n+1)}</small>`;}).join('');}
function cutHtml(pages,o){const cols=[...dependencyColumns(o).filter(c=>c.key==='number').map(c=>[c.key,c.label]),['name',o.showTaskNames===false?'Зона / расположение':'Работа / расположение'],...(o.showContractor?[['contractor','Подрядчик']]:[]),...(o.showComment?[['comment','Комментарий']]:[]),...(o.showProgress!==false?[['progress','Готово, %']]:[]),...(o.showQuantity?[['quantity','Выполнено / объём']]:[]),...(o.showDuration!==false?[['duration','Дней']]:[]),...(o.dateLayout?dateColumns(o).map(c=>[c.key,c.label]):[...(o.showBaseline!==false?[['baseStart','Базовое начало'],['baseFinish','Базовое окончание']]:[]),...(o.showCurrent!==false?[['start','Текущее начало'],['finish','Текущее окончание']]:[])]),...(o.showShift!==false?[['shiftStart','Сдвиг начала, дн.'],['shiftFinish','Сдвиг окончания, дн.']]:[]),...dependencyColumns(o).filter(c=>c.key!=='number').map(c=>[c.key,c.label])];
 return pages.map((p,index)=>`<section class="report-page report-cut ${o.compactWorkNames?'report-mockup':''} ${o.hideHeader?'no-report-header':''}" data-paper="${o.paper||'A3'}"><header><div><span class="report-eyebrow">СРЕЗ К БАЗОВОМУ ПЛАНУ</span>${printHeading(o)}</div><div class="report-period">На ${esc(o.date)}</div></header>${overallProgressHtml(o)}${reportMetricsHtml(o)}<div class="report-calendar-wrap"><table class="report-table report-cut-table"><colgroup>${cols.map(([key])=>`<col style="width:${cols.length===1?100:key==='name'?32:key==='comment'&&cols.length>2?commentWidth:(68-(o.showComment&&cols.length>2?commentWidth:0))/(cols.length-1-(o.showComment&&cols.length>2?1:0))}%">`).join('')}</colgroup><thead><tr>${cols.map(([key,title])=>heading(title,key.startsWith('base')?'report-base-heading':key==='start'||key==='finish'||key==='currentDates'?'report-current-heading':'')).join('')}</tr></thead><tbody>${p.rows.map(t=>`<tr class="${t.summary?'report-group':''} ${esc(t.category||'')}">${cols.map(([key])=>['number','predecessors','successors'].includes(key)?dependencyCell(t,key):key==='name'?`<td class="report-name">${nameHtml(t,o)}</td>`:key==='contractor'?contractorCell(t):key==='comment'?commentCell(t):key==='progress'?progressCell(t,o):key==='quantity'?`<td class="report-quantity">${t.summary?'':esc(t.quantity??'—')+' '+esc(t.unit||'')}</td>`:key==='duration'?`<td class="report-duration">${esc(t.duration??'—')}</td>`:key==='shiftStart'?shiftCell(delta(t.start,t.baseStart)):key==='shiftFinish'?shiftCell(delta(t.finish,t.baseFinish)):o.dateLayout&&dateColumns(o).some(c=>c.key===key)?dateCell(t,dateColumns(o).find(c=>c.key===key),o):`<td class="report-dates ${key.startsWith('base')?'report-base-column':'report-current-column'}">${t[key]?fmt(day(t[key])):'—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${pageFooter(`+ позже базового плана; − раньше. Состояние на выбранную дату.${esc(dependencyLegend(o))}`,(p.combinedPageIndex??index)+1,p.combinedPageCount??pages.length)}</section>`).join('');}
function drawLinks(document){
 const root=document.getElementById('printRoot'),geometry=rootWindow().GPR_LINKS;
 for(const page of root.querySelectorAll('.report-page')){
  page.querySelector('.report-arrows')?.remove();
  if(root.dataset.links!=='1'||!geometry)continue;
  const wrap=page.querySelector('.report-calendar-wrap'),grid=page.querySelector('.report-grid'),defs=page.querySelector('script.report-deps');
  if(!wrap||!grid||!defs)continue;
  const zoom=wrap.getBoundingClientRect().width/wrap.offsetWidth||1;
  const rect=el=>{const r=el.getBoundingClientRect();return Object.fromEntries(['left','right','top','bottom','width','height'].map(k=>[k,r[k]/zoom]));};
  const wr=rect(wrap),gr=rect(grid);if(!wr.width)continue;
  const data=JSON.parse(defs.textContent),by=new Map(data.map(t=>[t.id,t])),boxes=new Map;
  for(const row of page.querySelectorAll('tr[data-report-id]')){
   const t=by.get(row.dataset.reportId),bar=row.querySelector('.report-bar,.report-ms');
   if(t&&bar)boxes.set(t.id,{...geometry.box(rect(bar),{left:gr.left,top:wr.top}),startDay:day(t.start)/DAY,finishDay:day(t.finish)/DAY});
  }
  const marker='report-arrow-'+page.dataset.page,paths=new Map();
  const labelled=!!page.querySelector('.report-resource-label');
  const range={start:+page.dataset.start,end:+page.dataset.end};
  for(const t of data){
   const target=boxes.get(t.id);if(!target)continue;
   for(const pred of t.preds||[]){
    if(!pred.critical&&root.dataset.allLinks!=='1')continue;
    const source=boxes.get(pred.id),st=by.get(pred.id);if(!source||!st)continue;
    const type=pred.type||'ОН';
    if(!onPage(linkAnchor(st,type[0]),range)||!onPage(linkAnchor(t,type[1]),range))continue;
    const {d}=geometry.route(source,target,type,pred.lag,{clearance:labelled?6:8,width:gr.width});
    if(!paths.has(d)||pred.critical)paths.set(d,!!pred.critical);
   }
  }
  if(!paths.size)continue;
  const layer=document.createElement('div'),size=labelled?4:5;
  layer.className='report-arrows'+(labelled?' report-arrows-labelled':'');
  Object.assign(layer.style,{left:(gr.left-wr.left)/wr.width*100+'%',width:gr.width/wr.width*100+'%',height:'100%'});
  const arrow=(id,critical)=>`<marker id="${id}" viewBox="0 0 6 6" refX="6" refY="3" markerWidth="${size}" markerHeight="${size}" orient="auto" markerUnits="userSpaceOnUse"><path class="arrow-fill${critical?' report-critical':''}" d="M0,0L6,3L0,6z"/></marker>`;
  const markup=[...paths].sort((a,b)=>a[1]-b[1]).map(([d,critical])=>`<path${critical?' class="report-critical"':''} d="${d}" marker-end="url(#${marker}${critical?'-critical':''})"/>`).join('');
  layer.innerHTML=`<svg viewBox="0 0 ${gr.width} ${wr.height}" preserveAspectRatio="none" width="100%" height="100%"><defs>${arrow(marker,false)}${[...paths.values()].includes(true)?arrow(marker+'-critical',true):''}</defs>${markup}</svg>`;
  wrap.appendChild(layer);
 }
}
const CUT_ROW_AIR=.025,CUT_GROUP_GAP_MM=.65;
function autoSpacing(heights,groupCount,tableHeight,budget,unit,denseCut=false){
 const spare=Math.max(0,budget-tableHeight),density=Math.min(1,Math.max(0,(spare/budget-.12)/.35));
 const minGrowth=denseCut?CUT_ROW_AIR:0,minGap=denseCut?CUT_GROUP_GAP_MM:0;
 const growth=minGrowth+(.30-minGrowth)*density,gap=(minGap+(3-minGap)*density)*unit;
 const requested=heights.reduce((n,h)=>n+h*growth,0)+gap*groupCount;
 const scale=requested>0?Math.min(1,spare*(denseCut?.85:.5)/requested):0;
 return {growth:growth*scale,gap:gap*scale};
}
function groupStarts(body){
 return [...body.querySelectorAll('tbody tr.report-group')].filter(row=>
  row.previousElementSibling&&!row.previousElementSibling.classList.contains('report-group'));
}
function clearAutoSpacing(root){
 root.classList.remove('report-auto-spacing');
 root.querySelectorAll('.report-auto-gap').forEach(row=>row.remove());
}
function applyAutoSpacing(root,records){
 const layouts=records.map(({page,body,budget,unit})=>{
  const work=[...body.querySelectorAll('tbody tr:not(.report-group)')],groups=groupStarts(body);
  const heights=work.map(tr=>tr.getBoundingClientRect().height);
  const zoom=body.getBoundingClientRect().width/body.offsetWidth||1;
  return {page,work,groups,heights,zoom,...autoSpacing(heights,groups.length,body.getBoundingClientRect().height,Math.max(budget,1),unit,page.classList.contains('report-dynamics'))};
 });
 for(const {page,work,groups,heights,zoom,growth,gap} of layouts){
  if(growth>0)work.forEach((tr,i)=>tr.style.setProperty('--report-auto-row-height',heights[i]*(1+growth)/zoom+'px'));
  if(gap>0){
   page.style.setProperty('--report-auto-group-gap',gap/zoom+'px');
   for(const tr of groups){
    const spacer=tr.ownerDocument.createElement('tr');
    spacer.className='report-auto-gap';
    spacer.setAttribute('aria-hidden','true');
    const cell=spacer.insertCell();
    cell.colSpan=[...tr.cells].reduce((count,cell)=>count+cell.colSpan,0);
    tr.before(spacer);
   }
  }
 }
 root.classList.add('report-auto-spacing');
}
function fitPages(document){const root=document.getElementById('printRoot'),pages=[...root.querySelectorAll('.report-page')];if(!pages.length||root.getClientRects&&!root.getClientRects().length)return;
 const fill=root.dataset.fillHeight==='1',fit=root.dataset.fit==='1';
 clearAutoSpacing(root);
 for(const page of pages){page.classList.toggle('report-fill-height',fill);page.style.setProperty('--report-fit','1');page.style.removeProperty('--report-row-height');const wrap=page.querySelector('.report-calendar-wrap');if(wrap){
  for(const tr of wrap.querySelectorAll('tbody tr')){tr.style.removeProperty('height');tr.style.removeProperty('--report-auto-row-height');}
  wrap.style.zoom=page.classList.contains('report-dynamics')?'':'1';wrap.style.removeProperty('--report-fit');wrap.classList.remove('report-fit-cut');wrap.style.width='100%';
 }}
 const records=pages.map(page=>{const body=page.querySelector('.report-calendar-wrap'),unit=page.offsetWidth/sheetSize(page.dataset.paper,root.dataset.orientation).width,used=['header','.report-meta','.report-legend','footer','.report-metrics','.report-overall-progress','.cut-volume-table','.report-compact-status','.report-subtitle'].reduce((n,k)=>n+(page.querySelector(k)?.getBoundingClientRect().height||0),0);return {page,body,unit,budget:(sheetSize(page.dataset.paper,root.dataset.orientation).height-(page.dataset.paper==='A4'?8:12))*unit-used-13*unit,low:page.classList.contains('report-protect-font')?1:0,high:fill?1.6:1,protect:page.classList.contains('report-protect-font')};}).filter(r=>r.body&&r.unit>0);
 const setScale=(record,scale)=>{
  record.page.style.setProperty('--report-fit',String(scale));
  if(fit&&record.page.classList.contains('report-dynamics')){
   const manual=Number(record.page.style.getPropertyValue('--cut-print-scale'))||1;
   record.body.classList.add('report-fit-cut');
   record.body.style.setProperty('--report-fit','1');
   record.body.style.zoom=String(manual*Math.max(.1,scale));
  }
 };
 if(fit){
  const denseSpacing=!fill&&root.dataset.autoSpacing!=='0';
  for(const r of records){
   r.groups=denseSpacing&&r.page.classList.contains('report-dynamics')?groupStarts(r.body).length:0;
   r.reserve=denseSpacing&&r.page.classList.contains('report-dynamics');
  }
  const fits=r=>{
   const height=r.body.getBoundingClientRect().height;
   const air=r.reserve?height*CUT_ROW_AIR+Math.min(r.groups*CUT_GROUP_GAP_MM*r.unit,height*.04):0;
   return height+air<=r.budget;
  };
  if(!fill)for(const r of records)if(fits(r)){r.low=1;r.protect=true;}
  for(let i=0;i<7;i++){
   for(const r of records){if(r.protect)continue;r.mid=(r.low+r.high)/2;setScale(r,r.mid);}
   for(const r of records){if(r.protect)continue;if(fits(r))r.low=r.mid;else r.high=r.mid;}
  }
 }

 const regular=records.filter(r=>!r.page.classList.contains('report-critical-appendix'));
 const common=fit&&regular.length?Math.min(...regular.map(r=>r.low)):1;
 for(const r of records){
  const scale=r.page.classList.contains('report-critical-appendix')?1:common;
  setScale(r,scale);r.page.dataset.textScale=Math.round(scale*100)+'%';
 }
 const spacing=fill?regular.map(r=>{const rows=[...r.body.querySelectorAll('tbody tr')],height=r.body.getBoundingClientRect().height,extra=Math.max(0,(r.budget-height-r.unit)/Math.max(1,rows.length));return {...r,rows:rows.map(tr=>({tr,height:tr.getBoundingClientRect().height})),extra};}):[];
 for(const r of spacing)for(const row of r.rows)row.tr.style.height=Math.max(row.height,Math.min(18*r.unit,row.height+r.extra))/r.unit+'mm';
 if(!fill&&root.dataset.autoSpacing!=='0')applyAutoSpacing(root,records);
 const labels=records.map(r=>{const cell=r.page.querySelector('.report-day');return {page:r.page,width:cell?Math.max(...[...r.page.querySelectorAll('.report-day')].map(e=>e.getBoundingClientRect().width)):0};});for(const r of labels)if(r.width)r.page.style.setProperty('--mock-day-font',Math.min(8,Math.max(3.5,r.width/(r.page.dataset.calendarDetail==='day'?2:5)*.75))+'pt');
 fitBarThickness(document);
 fitResourceLabels(root);
}
let flushPrintLayout=()=>{};
function rootWindow(){return typeof window!=='undefined'?window:globalThis;}
function prepare(document,rows,options,keepToolbar=false){options.progressHasQuantity=!options.showQuantity&&rows.some(t=>t.progressQuantity);if(isCombinedPrint(options))options.combinedMetricRows=rows.metricRows||rows;options.dependencyRows=rows.dependencyRows||rows;options.criticalSource=rows.criticalSource||options.dependencyRows;const printable=options.showTaskNumbers!==false||options.showPredecessors||options.showSuccessors||isReadableMockup(options)?dependencyRows(rows,options.dependencyRows):rows;const pages=plan(printable,options.start,options.end,options.paper,options.span,options.mode,options.targetPages,options);if(options.showMetrics||options.showOverallProgress)options.metrics=metrics(rows.metricRows||rows,{...options.metricHistory,asOf:options.today});const root=document.getElementById('printRoot');const {markup,count}=scheduleReport(pages,options);if(keepToolbar)replacePages(root,markup);else root.innerHTML=markup;let style=document.getElementById('printPageStyle');if(!style){style=document.createElement('style');style.id='printPageStyle';document.head.appendChild(style);}root.dataset.rowTint=options.showRowTint?'1':'0';root.dataset.orientation=paperOrientation(options);root.dataset.paper=options.paper==='A4'?'A4':'A3';style.textContent=`@page{size:${root.dataset.paper} ${root.dataset.orientation};margin:10mm}`;root.dataset.links=options.showLinks||options.showCriticalPath||options.showCriticalAppendix?'1':'0';root.dataset.allLinks=options.showLinks?'1':'0';document.getElementById('printRoot').dataset.fit=options.targetPages||options.fillHeight?'1':'0';root.dataset.fillHeight=options.fillHeight?'1':'0';root.dataset.autoSpacing=options.autoSpacing===false?'0':'1';if(document.getElementById('printRoot').getClientRects?.().length){fitPages(document);drawLinks(document);}return count;}
const printLogoFooters=':scope > .report-page:not(.no-report-header) > .report-page-footer';
function syncPrintLogo(root){
 const toggle=root.querySelector('#reportShowLogo');
 if(!toggle)return;
 for(const footer of root.querySelectorAll(printLogoFooters)){
  const logo=footer.querySelector('.report-logo');
  if(!toggle.checked){logo?.remove();continue;}
  if(logo)continue;
  const image=root.ownerDocument.createElement('img');
  image.className='report-logo';
  image.alt='Power projects';
  image.src='assets/power-projects-logo.jpg';
  footer.append(image);
 }
}
function mountPrintLogo(root,button,onChange,checked=false){
 if(!root.querySelector(printLogoFooters))return;
 button.insertAdjacentHTML('beforebegin',`<label class="report-width-control"><input type="checkbox" id="reportShowLogo" ${checked?'checked':''}> Показывать логотип</label>`);
 const toggle=root.querySelector('#reportShowLogo');
 toggle.onchange=()=>{
  syncPrintLogo(root);
  onChange?.(toggle.checked);
 };
 syncPrintLogo(root);
}
async function printWithLogo(document){
 const logos=[...document.querySelectorAll('#printRoot .report-logo')];
 await Promise.all(logos.map(logo=>logo.decode?.().catch(()=>{logo.remove();})));
 document.defaultView.print();
}
function replacePages(root,markup){
 for(const page of root.querySelectorAll(':scope > .report-page'))page.remove();
 root.insertAdjacentHTML('beforeend',markup);
 syncPrintLogo(root);
}
function close(document){
 document.body.classList.remove('report-preview');
 const root=document.getElementById('printRoot');
 delete root.dataset.orientation;
 delete root.dataset.rowTint;
 delete root.dataset.paper;
 root.replaceChildren();
}
function preview(document,rows,options){
 let pages=prepare(document,rows,options);const root=document.getElementById('printRoot'),ganttMode=!options.mode||options.mode==='gantt',hasGantt=ganttMode&&options.compactWorkNames,width=Math.round(timelineColumns({...options,showGantt:true}).at(-1)[1]);
 const appendixAvailable=ganttMode&&options.criticalIds&&!!criticalAppendix(options);
 const rowTintControl=ganttMode?`<label class="report-width-control"><input type="checkbox" id="reportRowTint" ${options.showRowTint?'checked':''}> Подсветить строки по видам работ</label>`:'';
 const onlyWorkControl=ganttMode?'<label class="report-width-control"><input type="checkbox" id="reportOnlyWorkRows"> Только работы</label>':'';
 root.insertAdjacentHTML('afterbegin',`<div class="report-actions"><b>Предпросмотр · ${options.paper||'A3'} · Листов: ${pages}</b><label>Ориентация <select id="reportOrientation"><option value="landscape">Альбомная</option><option value="portrait">Книжная</option></select></label>${ganttMode?`<label class="report-width-control"><input type="checkbox" id="reportShowGantt" ${options.showGantt!==false?'checked':''}> Показывать Гант</label>${options.criticalIds?`<label class="report-width-control"><input type="checkbox" id="reportCriticalPath" ${options.showCriticalPath?'checked':''}> Критический путь</label>`:''}${options.criticalIds?`<label class="report-width-control" ${appendixAvailable?'':'title="Нет критических работ со сроками"'}><input type="checkbox" id="reportCriticalAppendix" ${options.showCriticalAppendix?'checked':''} ${appendixAvailable?'':'disabled'}> Критический путь отдельным листом</label>`:''}`:''}${hasGantt?`<label class="report-width-control">Ширина Ганта <input id="reportGanttWidth" type="range" min="20" max="65" step="1" value="${width}" aria-label="Ширина Ганта в предпросмотре"><output id="reportGanttWidthValue" for="reportGanttWidth">${width}%</output></label>`:''}${ganttMode?`<label class="report-width-control"><input type="checkbox" id="reportResourceName" ${options.showResourceName?'checked':''}> Название ресурса</label><label class="report-width-control"><input type="checkbox" id="reportPeople" ${options.showPeople?'checked':''}> Количество людей</label>`:''}${options.finishingGantt?`<label class="report-width-control">Шрифт календаря <input id="reportCalendarFont" type="range" min="6" max="11" step="0.5" value="${finishingCalendarFont(options)}"><output id="reportCalendarFontValue">${finishingCalendarFont(options).toLocaleString('ru-RU')} пт</output></label>`:''}${options.mode==='dynamics'||isReadableMockup(options)?`<label class="report-font-control">Шрифт таблиц <select id="reportFontSize" aria-label="Размер шрифта печати">${[9,10,11,12].map(n=>`<option value="${n}" ${n===(options.mode==='dynamics'?rootWindow().GPR_CUTS.cutFontSize(options):mockupFontSize(options))?'selected':''}>${n} pt</option>`).join('')}</select></label>`:''}${options.mode==='dynamics'?`<label class="report-width-control">Масштаб среза <input id="reportCutScale" type="range" min="100" max="150" step="5" value="${rootWindow().GPR_CUTS.cutPrintScale(options)}"><output id="reportCutScaleValue" for="reportCutScale">${rootWindow().GPR_CUTS.cutPrintScale(options)}%</output></label>`:''}<label class="report-width-control"><input type="checkbox" id="reportAutoSpacing" ${!options.fillHeight&&options.autoSpacing!==false?'checked':''}> Автоотступы</label><label class="report-width-control"><input type="checkbox" id="reportComment" ${(options.mode==='dynamics'?options.cutColumns?.comment!==false:options.showComment)?'checked':''}> Комментарий</label>${rowTintControl}${onlyWorkControl}<span class="report-preview-info">В диалоге браузера выберите «Сохранить как PDF»</span><button id="reportPrint" class="btn dark">Печать / Сохранить PDF</button><button id="reportClose" class="btn">Закрыть</button></div>`);
 document.body.classList.add('report-preview');root.style.removeProperty('--print-title-size');root.scrollTop=0;
 const sizeInfo=()=>{if(isReadableMockup(options)&&options.layout!=='fit'){root.querySelector('.report-preview-info').textContent='Шрифт таблицы: '+mockupFontSize(options)+' pt · Читаемый размер сохранён';return;}const sizes=[...root.querySelectorAll('[data-text-scale]')].map(p=>parseInt(p.dataset.textScale));if(sizes.length)root.querySelector('.report-preview-info').textContent='Размер текста: '+Math.min(...sizes)+'% · Сохранить как PDF в диалоге браузера';};
 const slider=document.getElementById('reportGanttWidth'),fontSelect=document.getElementById('reportFontSize');
 const cutScale=document.getElementById('reportCutScale'),calendarFont=document.getElementById('reportCalendarFont');
 let frame=null;
 if(cutScale){
  const output=document.getElementById('reportCutScaleValue');
  cutScale.oninput=()=>{output.textContent=cutScale.value+'%';};
  cutScale.onchange=()=>{
   options.cutPrintScale=+cutScale.value;
   pages=prepare(document,rows,options,true);
   if(options.layout!=='fit')pages=rootWindow().GPR_CUTS.repaginate(document,rows,options);
   root.querySelector('.report-actions>b').textContent='Предпросмотр · '+(options.paper||'A3')+' · Листов: '+pages;
   fitPages(document);
   sizeInfo();
  };
 }
 const applyWidth=()=>{
  if(fontSelect&&options.mode==='dynamics'){
   options.cutFontSize=+fontSelect.value;
   options.onCutFontChange?.(options.cutFontSize);
   for(const page of root.querySelectorAll('.report-dynamics'))page.style.setProperty('--cut-font',options.cutFontSize+'pt');
  }else if(fontSelect){
   options.mockupFontSize=+fontSelect.value;
   for(const page of root.querySelectorAll('.report-readable-mockup'))page.style.setProperty('--report-readable-font',options.mockupFontSize+'pt');
  }
  if(calendarFont)options.calendarFont=+calendarFont.value;
  if(slider)options.ganttWidth=+slider.value;
  if(slider){
   const output=document.getElementById('reportGanttWidthValue'),actual=timelineColumns({...options,showGantt:true}).at(-1)[1];
   output.textContent=Math.round(actual)+'%';
   output.title=actual<+slider.value?'Часть ширины заняли столбцы. Для более широкого Ганта выберите альбомный формат или больший лист.':'';
  }
  if(slider||calendarFont){const cols=new Map(timelineColumns(options));for(const page of root.querySelectorAll('.report-page[data-start]:not(.report-critical-appendix)')){
   if(calendarFont)page.style.setProperty('--finishing-calendar-font',finishingCalendarFont(options)+'pt');
   for(const col of page.querySelectorAll('col[data-column]'))if(cols.has(col.dataset.column))col.style.width=cols.get(col.dataset.column)+'%';
   if(options.showGantt!==false){const scale=calendarScale(+page.dataset.start,+page.dataset.end,options);page.querySelector('.report-months').innerHTML=scale.months;page.querySelector('.report-days').innerHTML=scale.days;page.dataset.calendarDetail=scale.detail;}
  }}if(options.mode==='dynamics'&&options.layout!=='fit'){pages=rootWindow().GPR_CUTS.repaginate(document,rows,options);root.querySelector('.report-actions>b').textContent='Предпросмотр · '+(options.paper||'A3')+' · Листов: '+pages;}if(isReadableMockup(options)&&options.layout!=='fit'){pages=repaginateMockup(document,rows,options);root.querySelector('.report-actions>b').textContent='Предпросмотр · '+(options.paper||'A3')+' · Листов: '+pages;}fitPages(document);drawLinks(document);sizeInfo();
 };
 const orientation=document.getElementById('reportOrientation'),showGantt=document.getElementById('reportShowGantt');
 orientation.value=paperOrientation(options);
 const redrawLayout=()=>{
  if(frame!==null){window.cancelAnimationFrame(frame);frame=null;}
  const scroll=root.scrollTop;
  pages=prepare(document,rows,options,true);
  root.querySelector('.report-actions>b').textContent='Предпросмотр · '+(options.paper||'A3')+' · Листов: '+pages;
  root.scrollTop=scroll;
  applyWidth();
 };
 orientation.onchange=()=>{options.orientation=orientation.value;redrawLayout();};
 const appendixToggle=document.getElementById('reportCriticalAppendix');
 if(appendixToggle)appendixToggle.onchange=()=>{
  options.showCriticalAppendix=appendixToggle.checked;
  redrawLayout();
 };
 const criticalToggle=document.getElementById('reportCriticalPath');
 if(criticalToggle)criticalToggle.onchange=()=>{
  options.showCriticalPath=criticalToggle.checked;
  const setting=document.getElementById('printCriticalPath');if(setting)setting.checked=criticalToggle.checked;
  redrawLayout();
 };
 if(showGantt){
  const controls=[slider,calendarFont,criticalToggle,document.getElementById('reportResourceName'),document.getElementById('reportPeople')].filter(Boolean);
  const updateControls=()=>controls.forEach(control=>{control.disabled=!showGantt.checked;});
  showGantt.onchange=()=>{options.showGantt=showGantt.checked;updateControls();redrawLayout();};
  updateControls();
 }
 const onlyWork=document.getElementById('reportOnlyWorkRows');
 if(onlyWork){
  onlyWork.checked=!!options.onlyWorkRows;
  onlyWork.onchange=()=>{options.onlyWorkRows=onlyWork.checked;redrawLayout();};
 }
 const rowTint=document.getElementById('reportRowTint');
 if(rowTint)rowTint.onchange=()=>{
  options.showRowTint=rowTint.checked;
  root.dataset.rowTint=rowTint.checked?'1':'0';
 };
 const spacingToggle=document.getElementById('reportAutoSpacing');
 spacingToggle.onchange=()=>{
  options.autoSpacing=spacingToggle.checked;
  if(spacingToggle.checked&&options.fillHeight){
   options.fillHeight=false;root.dataset.fillHeight='0';root.dataset.fit=options.targetPages?'1':'0';
  }
  root.dataset.autoSpacing=spacingToggle.checked?'1':'0';
  applyWidth();
 };
 for(const [id,key,settingId] of [['reportResourceName','showResourceName','printResourceName'],['reportPeople','showPeople','printPeople'],['reportComment','showComment','printComment']]){
  const toggle=document.getElementById(id);
  if(!toggle)continue;
  toggle.onchange=()=>{
   if(frame!==null){window.cancelAnimationFrame(frame);frame=null;}
   options[key]=toggle.checked;
   if(key==='showComment'&&options.mode==='dynamics')options.cutColumns={...options.cutColumns,comment:toggle.checked};
   const setting=document.getElementById(settingId);if(setting)setting.checked=toggle.checked;
   const actions=root.querySelector('.report-actions');
   const scroll=root.scrollTop;
   pages=prepare(document,rows,options,true);
   root.scrollTop=scroll;
   actions.querySelector('b').textContent='Предпросмотр · '+(options.paper||'A3')+' · Листов: '+pages;
   applyWidth();
  };
 }
 if(!options.hideHeader&&rootWindow().GPR_PRINT_TITLE){
  const toolbar=root.querySelector('.report-actions');
  const heading=root.querySelector('[data-auto-print-title]');
  const size=heading?Math.round(parseFloat(document.defaultView.getComputedStyle(heading).fontSize)*.75)||18:18;
  const defaultTitle=heading?.dataset.autoPrintTitle||options.title||'';
  rootWindow().GPR_PRINT_TITLE.mount(toolbar,{title:options.printTitleOverride,defaultTitle,size,allowAutomatic:true,onChange:(title,size)=>{
   options.printTitleOverride=title;
   root.style.setProperty('--print-title-size',size+'pt');
   for(const heading of root.querySelectorAll('[data-auto-print-title]'))heading.textContent=options.printTitleOverride??heading.dataset.autoPrintTitle;
   for(const label of root.querySelectorAll('[data-critical-schedule-title]'))label.textContent=options.printTitleOverride??options.title;
   if(frame!==null)window.cancelAnimationFrame(frame);
   frame=window.requestAnimationFrame(()=>{frame=null;applyWidth();});
  }});
 }
 if(calendarFont)calendarFont.oninput=()=>{
  document.getElementById('reportCalendarFontValue').textContent=Number(calendarFont.value).toLocaleString('ru-RU')+' пт';
  if(frame!==null)window.cancelAnimationFrame(frame);
  frame=window.requestAnimationFrame(()=>{frame=null;applyWidth();});
 };
 if(fontSelect)fontSelect.onchange=()=>{const setting=document.getElementById('printMockupFont');if(setting&&options.mode!=='dynamics')setting.value=fontSelect.value;applyWidth();};
 if(slider)slider.oninput=()=>{
  document.getElementById('reportGanttWidthValue').textContent=slider.value+'%';
  const setting=document.getElementById('printGanttWidth');if(setting){setting.value=slider.value;document.getElementById('printGanttWidthValue').textContent=slider.value+'% · таблица '+(100-slider.value)+'%';}
  if(frame!==null)window.cancelAnimationFrame(frame);frame=window.requestAnimationFrame(()=>{frame=null;applyWidth();});
 };
 const printButton=document.getElementById('reportPrint');
 mountPrintLogo(root,printButton);
 if(options.mode==='dynamics'&&options.layout!=='fit'){pages=rootWindow().GPR_CUTS.repaginate(document,rows,options);root.querySelector('.report-actions>b').textContent='Предпросмотр · '+(options.paper||'A3')+' · Листов: '+pages;}if(isReadableMockup(options)&&options.layout!=='fit'){pages=repaginateMockup(document,rows,options);root.querySelector('.report-actions>b').textContent='Предпросмотр · '+(options.paper||'A3')+' · Листов: '+pages;}fitPages(document);drawLinks(document);sizeInfo();
 flushPrintLayout=()=>{if(frame!==null){window.cancelAnimationFrame(frame);frame=null;applyWidth();}};
 printButton.onclick=()=>{flushPrintLayout();return printWithLogo(document);};
 document.getElementById('reportClose').onclick=()=>{if(frame!==null)window.cancelAnimationFrame(frame);flushPrintLayout=()=>{};close(document);};return pages;
}
if(typeof window!=='undefined'){
 // Measure the arrows again for paper without repaginating the already fitted sheets.
 window.addEventListener('beforeprint',()=>{
  flushPrintLayout();
  if(document.body.classList.contains('report-preview'))drawLinks(document);
 });
 window.addEventListener('afterprint',()=>window.requestAnimationFrame(()=>{
  if(document.body.classList.contains('report-preview'))drawLinks(document);
 }));
}
root.GPR_REPORT={sheetSize,calendarSpan,clearAutoSpacing,autoSpacing,isCombinedPrint,combinedRows,combinedPlan,combinedPageOptions,markContinuations,isReadableMockup,mockupFontSize,mockupPart,readableMockupPlan,repaginateMockup,barThickness,fittedBarThickness,fitBarThickness,calendarArtwork,ganttWidth,timelineColumns,dependencyColumns,dependencyRows,dependencyCell,dependencyLegend,pageFooter,overallProgressHtml,reportMetricsHtml,refreshGroups,metrics,metricsHtml,progressValue,sectionRows,finishingRows,calendarScale,overlaps,filterRows,plan,html,printHeading,prepare,preview,close,replacePages,drawLinks,fitPages,mountPrintLogo,printWithLogo};if(typeof module!=='undefined')module.exports=root.GPR_REPORT;
})(typeof window!=='undefined'?window:globalThis);













