const {test}=require('node:test'),assert=require('node:assert/strict'),R=require('./report');require('./cuts');
const work=(id,num,preds=[])=>({id,num,name:'Работа '+num,preds,start:'2026-11-25',finish:'2026-11-30',baseStart:'2026-11-25',baseFinish:'2026-11-30',progress:'0%'});
const full=[work('a',10),work('b',20,[{id:'a',type:'ОН',lag:2}]),work('c',30,[{id:'b',type:'НН',lag:-1}])],pages=rows=>[{start:Date.parse('2026-11-25'),end:Date.parse('2026-11-30'),rows}],options={title:'Печать',paper:'A3',compactWorkNames:true,dateLayout:'ranges',dependencyRows:full,firstDate:'2026-11-24',secondDate:'2026-11-25'};
test('Hidden predecessors and successors retain source numbers and actual relation directions',()=>{const before=JSON.stringify(full),[row]=R.dependencyRows([{id:'b',name:'Работа 20'}],full);assert.equal(row.reportNumber,'20');assert.deepEqual(row.reportPredecessors.map(x=>x.text),['№ 10 · FS +2 дн.']);assert.deepEqual(row.reportSuccessors.map(x=>x.text),['№ 30 · SS -1 дн.']);assert.equal(JSON.stringify(full),before);});
test('Every dependency anchor and fractional lag is readable; missing references never expose internal IDs',()=>{const rows=R.dependencyRows([work('b',20,[{id:'a',type:'ОО',lag:.5},{id:'missing-secret-id',type:'НО',lag:-2}])],full);assert.equal(rows[0].reportPredecessors[0].text,'№ 10 · FF +0,5 дн.');assert.equal(rows[0].reportPredecessors[1].text,'Работа отсутствует · SF -2 дн.');});
for(const mode of ['gantt','cut','facts','dynamics'])test(mode+': optional relationship headers match table cells and can be switched independently',()=>{for(const [pred,succ] of [[false,false],[true,false],[false,true],[true,true]]){const h=R.html(pages([full[1]]),{...options,mode,showPredecessors:pred,showSuccessors:succ});assert.equal(h.includes('>Предшественники<'),pred);assert.equal(h.includes('>Последователи<'),succ);assert.equal(h.includes('report-number'),true);if(pred)assert(h.includes('№ 10 · FS +2 дн.'));if(succ)assert(h.includes('№ 30 · SS -1 дн.'));const columns=(h.match(/<col /g)||[]).length,header=h.match(/<thead>([\s\S]*?)<\/thead>/)[1],body=h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];assert.equal((header.match(/<th[ >]/g)||[]).length,columns);assert.equal((body.match(/<td[ >]/g)||[]).length,columns);}});
test('Readiness is independent of all other metrics and uses completed work excluded by print period',()=>{const rows=[full[1]];rows.metricRows=[{...full[0],progress:'100%'},full[1]];const printRoot={dataset:{},innerHTML:'',querySelectorAll:()=>[]},style={},doc={getElementById:id=>id==='printRoot'?printRoot:style};const o={...options,mode:'gantt',start:'2026-11-25',end:'2026-11-30',showMetrics:false,showOverallProgress:true};R.prepare(doc,rows,o);assert.equal(o.metrics.progress,50);assert(printRoot.innerHTML.includes('Общая готовность'));assert(printRoot.innerHTML.includes('50%'));assert(!printRoot.innerHTML.includes('class="report-metrics"'));assert(!R.html(pages(rows),{...o,showOverallProgress:false}).includes('Общая готовность'));});
test('Enabled readiness avoids duplicating the readiness in the other metrics panel',()=>{const o={metrics:R.metrics(full),showOverallProgress:true,showMetrics:true};assert(R.overallProgressHtml(o).includes('Общая готовность'));const rest=R.reportMetricsHtml(o);assert(!rest.includes('<small>Готовность</small>'));assert(rest.includes('Позже базы'));});
test('Numbering remains stable across pages, filters and source summaries',()=>{const source=[{id:'g',summary:true},...full];const a=R.dependencyRows(full,source),b=R.dependencyRows([full[1]],source);assert.equal(a[1].reportNumber,b[0].reportNumber);assert.equal(R.dependencyRows([source[0]],source)[0].reportNumber,'');});
test('All selected columns fit the page width and leave space for the calendar',()=>{const h=R.html(pages(full),{...options,showPredecessors:true,showSuccessors:true,dateLayout:'separate',showQuantity:true}),cols=h.match(/<colgroup>([\s\S]*?)<\/colgroup>/)[1],widths=[...cols.matchAll(/width:([\d.]+)%/g)].map(x=>+x[1]);assert(Math.abs(widths.reduce((a,b)=>a+b)-100)<.00001);assert(widths.at(-1)>=20);});
test('Dependency labels are escaped as text',()=>{const h=R.html(pages([work('b',20,[{id:'gone',label:'<script>bad()</script>',type:'FS',lag:0}])]),{...options,showPredecessors:true});assert(h.includes('&lt;script&gt;bad()&lt;/script&gt;'));assert(!h.includes('<script>bad()</script>'));});

test('Selected columns retain space for values on a narrow sheet with a wide Gantt',()=>{
 const o={...options,paper:'A4',orientation:'portrait',dateLayout:'separate',ganttWidth:65,
  showPredecessors:true,showSuccessors:true,showQuantity:true,showComment:true,showContractor:true};
 const cols=R.timelineColumns(o),widths=new Map(cols),page=R.sheetSize(o.paper,o.orientation).width-6;
 assert(widths.get('calendar')>=20&&widths.get('calendar')<65);
 assert(Math.abs(cols.reduce((n,[,w])=>n+w,0)-100)<1e-8);
 for(const key of ['start','finish','baseStart','baseFinish'])assert(widths.get(key)*page/100>=15);
 assert(widths.get('progress')*page/100>=11.5);
 assert(!new Map(R.timelineColumns({...o,showGantt:false})).has('calendar'));
});
test('Progress can wrap before its quantity and the dedicated quantity column avoids duplication',()=>{
 const start=Date.parse('2026-11-18'),end=start;
 const rows=[{...work('a',1),progress:'100%',progressQuantity:true,quantity:'0 / 8',unit:'шт.'}];
 const o={...options,showProgress:true,showQuantity:false};
 const html=R.html([{start,end,rows}],o);
 assert.match(html,/<span class="report-progress-value">100%<\/span> <span class="report-progress-quantity">0 \/ 8 шт\.<\/span>/);
 const separate=R.html([{start,end,rows}],{...o,showQuantity:true});
 assert.doesNotMatch(separate,/report-progress-quantity/);
 assert.match(separate,/<td class="report-quantity">0 \/ 8 шт\.<\/td>/);
});

test('Gantt width validates bounds and retains automatic layout for old callers',()=>{assert.equal(R.ganttWidth({}),null);assert.equal(R.ganttWidth({ganttWidth:'invalid'}),null);assert.equal(R.ganttWidth({ganttWidth:5}),20);assert.equal(R.ganttWidth({ganttWidth:90}),65);assert.equal(R.ganttWidth({ganttWidth:'50'}),50);const old=R.timelineColumns(options);assert.equal(old.at(-1)[1],40);});
test('Automatic date labels follow actual Gantt width without removing calendar grid',()=>{const a=Date.parse('2026-11-01'),b=Date.parse('2026-11-30'),o={...options,calendarDetail:'auto'};assert.equal(R.calendarScale(a,b,{...o,ganttWidth:20}).detail,'week');assert.equal(R.calendarScale(a,b,{...o,ganttWidth:65}).detail,'day');for(const ganttWidth of [20,65]){const h=R.html([{start:a,end:b,rows:[full[1]]}],{...o,ganttWidth,showGrid:true,gridDetail:'day'});assert(h.includes('data-column="calendar" style="width:'+ganttWidth+'%"'));assert.equal((h.match(/class="report-gridline"/g)||[]).length,29);}});

test('Dense print reuses one vector calendar per sheet instead of repeating grid lines in each row',()=>{const works=Array.from({length:100},(_,i)=>work('w'+i,i)),p=[{start:Date.parse('2026-11-01'),end:Date.parse('2026-12-31'),rows:works}],o={...options,showGrid:true,gridDetail:'day',today:'2026-11-26'},h=R.html(p,o);assert.equal((h.match(/class="report-calendar-art"/g)||[]).length,100);assert.equal((h.match(/class="report-gridline(?: report-month-line)?"/g)||[]).length,60);assert.equal((h.match(/class="report-calendar-defs"/g)||[]).length,1);assert(!h.includes('class="report-deps"'));assert(R.html(p,{...o,showLinks:true}).includes('class="report-deps"'));const art=R.calendarArtwork(p[0].start,p[0].end,o,'test-grid');assert.equal(art.sundays,9);assert.equal(art.lines,60);assert.equal(R.calendarArtwork(p[0].start,p[0].end,{...o,showGrid:false},'test-grid').lines,0);});
test('Packing consecutive sections preserves all works and avoids sparse mandatory sheets',()=>{const rows=Array.from({length:5},(_,i)=>[{id:'s'+i,summary:true,sectionKey:'s'+i,name:'Раздел '+i},{...work('w'+i,i),parent:'s'+i,sectionKey:'s'+i}]).flat(),o={layout:'readable',sectionBreaks:false},pages=R.plan(rows,'2026-11-01','2026-12-31','A3',61,'gantt',0,o);assert.equal(pages.length,1);assert.equal(pages.flatMap(p=>p.rows).filter(t=>!t.summary).length,5);});

test('Fixed bar thickness is the default on every Gantt page and can be disabled',()=>{const p=pages(full),h=R.html(p,options);assert(h.includes('report-fixed-bars'));assert(h.includes('data-bar-thickness="2"'));assert(h.includes('--report-bar-height:2mm'));assert(!R.html(p,{...options,fixedBars:false}).includes('report-fixed-bars'));assert(R.html(p,{...options,barThickness:1.5}).includes('--report-bar-height:1.5mm'));});
test('Thickness settings are bounded and cannot inject page styles',()=>{assert.equal(R.barThickness({}),2);assert.equal(R.barThickness({barThickness:0}),1);assert.equal(R.barThickness({barThickness:10}),3);assert.equal(R.barThickness({barThickness:'invalid;display:none'}),2);});
test('Document-wide thickness stays fixed in taller rows and only shrinks for a densely fitted sheet',()=>{for(const minRow of [4,8,18,40])assert.equal(R.fittedBarThickness(2,minRow),2);assert(Math.abs(R.fittedBarThickness(2,2.5)-1.6)<1e-9);assert.equal(R.fittedBarThickness(2,Infinity),2);});

test('Main Gantt and critical appendix fit bar thickness independently',()=>{
 const {parseHTML}=require('linkedom');
 const {document}=parseHTML('<html><head></head><body><main id="printRoot"></main></body></html>');
 const o={...options,mode:'gantt',start:full[0].start,end:full[0].finish,barThickness:1.5,
  criticalIds:new Set([full[0].id])};
 const thicknesses=(showCriticalAppendix,mainHeight,appendixHeight)=>{
  R.prepare(document,full,{...o,showCriticalAppendix});
  const sheets=[...document.querySelectorAll('.report-fixed-bars')];
  for(const sheet of sheets){
   Object.defineProperty(sheet,'offsetWidth',{value:R.sheetSize(o.paper).width});
   const height=sheet.classList.contains('report-critical-appendix')?appendixHeight:mainHeight;
   for(const cell of sheet.querySelectorAll('td.report-grid'))cell.getBoundingClientRect=()=>({height});
  }
  R.fitBarThickness(document);
  const root=document.getElementById('printRoot'),property='--report-bar-render-height';
  return sheets.map(sheet=>{
   const height=sheet.style.getPropertyValue(property)||root.style.getPropertyValue(property);
   return Math.round(Number.parseFloat(height)*100)/100;
  });
 };
 assert.deepEqual(thicknesses(false,4),[1.5]);
 assert.deepEqual(thicknesses(true,4,4),[1.5,2]);
 assert.deepEqual(thicknesses(true,4,1.9),[1.5,1]);
 assert.deepEqual(thicknesses(true,1.9,4),[1,2]);
 assert.deepEqual(thicknesses(false,4),[1.5]);
});

const trial={...options,profile:'mockup-block2',mockupReadable:true,mockupFontSize:10,layout:'readable',ganttWidth:40,showDuration:false,showShift:false,showContext:false,showOverallProgress:true};
test('Readable presentation is restricted to the exact mockup graph and Gantt mode',()=>{assert(R.isReadableMockup(trial));for(const profile of ['facade','finishing-main','parking-main','lifts-main','future'])assert(!R.isReadableMockup({...trial,profile}));for(const mode of ['facts','cut','dynamics'])assert(!R.isReadableMockup({...trial,mode}));assert(!R.isReadableMockup({...trial,mockupReadable:false}));});
test('Mockup compact header and full dates preserve source dates and keep other print profiles unchanged',()=>{const source=JSON.stringify(full),o={...trial,mode:'gantt',metrics:R.metrics(full),date:'26.11.26'},h=R.html(pages(full),o);assert(h.includes('report-protect-font'));assert(h.includes('report-compact-status'));assert(!h.includes('report-progress-track'));assert(h.includes('25.11.26 — 30.11.26'));assert(h.includes('--report-readable-font:10pt'));assert.equal(JSON.stringify(full),source);for(const profile of ['facade','finishing-main','parking-main','lifts-main']){const normal=R.html(pages(full),{...o,profile});assert(!normal.includes('report-protect-font'));assert(normal.includes('25.11.26 — 30.11.26'));assert(normal.includes('report-progress-track'));}});
test('Exact row heights paginate without shrinking or losing works; room headings repeat on continuation',()=>{const rows=[{id:'supply',summary:true,name:'Поставка'},...Array.from({length:20},(_,i)=>({...work('s'+i,i),parent:'supply'})),{id:'room',summary:true,name:'Номер TWIN'},...Array.from({length:30},(_,i)=>({...work('r'+i,100+i),parent:'room'}))],heights=new Map(rows.map(t=>[t.id,4])),o={...trial,mockupRowHeights:heights,mockupBodyBudgetMM:140},p=R.plan(rows,'2026-11-01','2026-12-31','A3',61,'gantt',0,o);assert.equal(p.length,2);assert.equal(p[0].subtitle,'Поставки, мебель и фасадные работы');assert.equal(p[1].subtitle,'Номера и коридор');assert.equal(p.flatMap(p=>p.rows).filter(t=>!t.summary).length,50);for(const page of p)assert(page.rows.reduce((n,t)=>n+heights.get(t.id),0)<=140);const more=R.plan(rows,'2026-11-01','2026-12-31','A3',61,'gantt',0,{...o,mockupBodyBudgetMM:80});assert(more.length>2);assert.equal(more.flatMap(p=>p.rows).filter(t=>!t.summary).length,50);assert(more.some(p=>p.rows.some(t=>t.continued)));});
test('Mockup supports selectable readable sizes with a safe 9 pt default',()=>{for(const size of [9,10,11,12])assert.equal(R.mockupFontSize({mockupFontSize:size}),size);assert.equal(R.mockupFontSize({mockupFontSize:5}),9);});


test('Mockup dates include year in both layouts across a year boundary',()=>{for(const dateLayout of ['ranges','separate']){const row={...full[0],start:'2026-12-28',finish:'2027-01-15',baseStart:'2026-12-20',baseFinish:'2027-01-10'},h=R.html(pages([row]),{...trial,dateLayout});for(const date of ['28.12.26','15.01.27','20.12.26','10.01.27'])assert(h.includes(date));}});
test('Mockup row numbers and optional bar percentages do not depend on relationship columns',()=>{const row={...full[0],progress:'70%'},h=R.html(pages([row]),trial);assert(h.includes('report-number'));assert(h.includes('report-bar-progress'));assert(h.includes('>70%</span>'));assert(!R.html(pages([row]),{...trial,showBarProgress:false}).includes('class="report-bar-progress"'));});

test('First section appearances on later sheets are not continuations in fitted layout',()=>{const rows=[{id:'twin',summary:true,name:'Номер TWIN'},...Array.from({length:3},(_,i)=>({...work('tw'+i,i),parent:'twin'})),{id:'exe',summary:true,name:'Номер EXECUTIVE'},...Array.from({length:3},(_,i)=>({...work('ex'+i,i+10),parent:'exe'}))],p=R.plan(rows,'2026-11-01','2026-12-31','A3',61,'gantt',2,{...trial,layout:'fit'});assert.equal(p.length,2);assert.equal(p[1].rows.find(t=>t.id==='exe').continued,false);});
test('Only a section with works on an earlier sheet is marked continued; each time interval starts fresh',()=>{const group={id:'g',summary:true,name:'Коридор'},a={...work('a',1),parent:'g'},b={...work('b',2),parent:'g'},pages=[{start:1,end:2,rows:[group,a]},{start:1,end:2,rows:[group,b]},{start:3,end:4,rows:[group,a]}],before=JSON.stringify(pages),fixed=R.markContinuations(pages);assert.deepEqual(fixed.map(p=>p.rows[0].continued),[false,true,false]);assert.equal(JSON.stringify(pages),before);});


test('Contractor has an optional column in each shared schedule print mode',()=>{
 require('./cuts');
 const report=require('./report'),rows=[{id:'a',name:'Кладка',contractor:'КСБ & Co',start:'2026-11-24',finish:'2026-11-30'}];
 for(const mode of ['gantt','facts','cut','dynamics']){
  const o={mode,layout:'readable',paper:'A3',compactWorkNames:true,title:'Проверка',firstDate:'2026-11-24',secondDate:'2026-11-30',start:'2026-11-24',end:'2026-11-30'};
  const options=enabled=>({...o,showContractor:enabled,cutColumns:{contractor:enabled}});
  const pages=report.plan(rows,o.start,o.end,o.paper,7,mode,0,o);
  assert.match(report.html(pages,options(true)),/>Подрядчик</);
  assert.match(report.html(pages,options(true)),/>КСБ &amp; Co</);
  assert.doesNotMatch(report.html(pages,options(false)),/>Подрядчик<|КСБ &amp; Co/);
 }
});

test('Work numbers can be hidden even in readable printouts with dependency columns',()=>{
 for(const mode of ['gantt','cut','facts','dynamics']){
  const html=R.html(pages([full[1]]),{...options,mode,profile:'mockup-block2',mockupReadable:true,showTaskNumbers:false,showPredecessors:true});
  assert.doesNotMatch(html,/class="report-dependency report-number"/);
  assert.match(html,/№ 10 · FS \+2 дн\./);
 }
});

test('Finishing floor print hides dates and bars by default, or calculates them from printed work',()=>{
 const work={id:'w',name:'Устройство стяжек',sectionKey:'f1',sectionTitle:'Этаж 1',progress:0,start:'2026-12-03',finish:'2026-12-07',baseStart:'2026-12-02',baseFinish:'2026-12-06'};
 const outside={...work,id:'other',progress:100,start:'2026-11-01',finish:'2027-03-01',baseStart:'2026-10-01',baseFinish:'2027-02-01'};
 const o={mode:'gantt',finishingGantt:true,compactWorkNames:true,showShift:true};
 const rows=R.finishingRows([work],o,[work,outside]);
 assert.equal(rows[0].progress,'50%');
 assert.equal(rows[0].start,null);
 const render=items=>R.html(R.plan(items,'2026-12-01','2026-12-31','A3',31,'gantt',0,o),o);
 const group=render(rows).match(/<tr[^>]* class="report-group[^]*?<\/tr>/)[0];
 assert(!group.includes('report-current-dates')&&!group.includes('class="report-bar"')&&!group.includes('class="report-base"'));
 const dated=R.finishingRows([work],{...o,finishingSectionDates:true},[work,outside]);
 assert.deepEqual([dated[0].start,dated[0].finish,dated[0].baseStart,dated[0].baseFinish],
  [work.start,work.finish,work.baseStart,work.baseFinish]);
 assert.match(render(dated),/report-group[^]*?03\.12\.26 — 07\.12\.26/);
});

test('Finishing block print groups numerically and keeps floors visible with optional context off',()=>{
 const work=(id,block,floor,start)=>({id,name:'Устройство стяжек',blockTitle:'Главный корпус · Блок '+block,
  sectionTitle:'Этаж '+floor,floor:String(floor),floorTitle:floor===-1?'Подвал':'Этаж '+floor,start,finish:start});
 const rows=[work('b10',10,1,'2026-12-01'),work('f10',2,10,'2026-12-01'),work('late',2,2,'2026-12-07'),
  work('early',2,2,'2026-12-05'),work('basement',2,-1,'2026-12-01')];
 const o={mode:'gantt',finishingGantt:true,finishingView:'blocks',compactWorkNames:true,showContext:false};
 const result=R.finishingRows(rows,o);
 assert.deepEqual(result.filter(t=>t.summary).map(t=>t.name),['Главный корпус · Блок 2','Главный корпус · Блок 10']);
 assert.deepEqual(result.filter(t=>!t.summary).map(t=>t.id),['basement','early','late','f10','b10']);
 assert.match(R.html(R.plan(result,'2026-12-01','2026-12-31'),o),/report-zone">Подвал/);
});

test('Gantt prints each resource field independently in all schedule profiles',()=>{
 const task={id:'resource',name:'Работа',start:'2026-12-01',finish:'2026-12-11',resourceName:'Бригада <1>',people:6};
 const page={start:Date.parse('2026-12-01'),end:Date.parse('2026-12-31'),rows:[task,
  {...task,id:'rig',resourceName:'Буровая 1',people:null},{...task,id:'summary',summary:true},{...task,id:'milestone',milestone:true}]};
 for(const profile of ['finishing-main','mockup-block2','facade','parking-main','lifts-main','combined-main']){
  const o={mode:'gantt',profile,showTaskNumbers:false};
  const both=R.html([page],{...o,showResourceName:true,showPeople:true});
  assert.equal((both.match(/class="report-resource-label"/g)||[]).length,2);
  assert.match(both,/>Бригада &lt;1&gt; · 6 чел\.<\/span>/);
  assert.match(both,/>Буровая 1<\/span>/);
  assert.match(R.html([page],{...o,showPeople:true}),/>6 чел\.<\/span>/);
  assert.doesNotMatch(R.html([page],o),/class="report-resource-label"/);
 }
});

test('Print settings cancel closes the dialog without submitting a form',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
 const workspace=fs.readFileSync(__dirname+'/workspace-tools.js','utf8');
 for(const page of ['mockup','index']){
  const {document,window}=parseHTML(fs.readFileSync(__dirname+'/'+page+'.html','utf8'));
  vm.runInNewContext(workspace,{document,window});
  window.GPR_WORKSPACE.printControls();
  const dialog=document.getElementById('printDialog'),cancel=document.getElementById('cancelPrint');
  let result;
  dialog.close=value=>{result=value;};
  assert.equal(cancel.getAttribute('type'),'button');
  assert.equal(cancel.closest('form'),null);
  cancel.onclick();
  assert.equal(result,'cancel');
 }
});

test('Returning from print realigns the schedule selector with the open graph',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const mockup=fs.readFileSync(__dirname+'/mockup.js','utf8');
 const selector={value:'mockup-block2',options:[{value:'mockup-block2'},{value:'parking-main'}]};
 const handlers={};
 let closed=0;
 const document={},window={
  addEventListener:(event,handler)=>{handlers[event]=handler;},
  GPR_REPORT:{close:doc=>{assert.equal(doc,document);closed++;}}
 };
 const dialog={addEventListener:(event,handler)=>{handlers[event]=handler;}};
 const context={window,document,sid:'parking-main',$:id=>id==='scheduleSelect'?selector:dialog,requestAnimationFrame:fn=>fn()};
 vm.runInNewContext(mockup.slice(mockup.indexOf('function syncScheduleSelect('),mockup.indexOf("$('export').onclick")),context);
 for(const event of ['close','afterprint','pageshow']){
  selector.value='mockup-block2';
  handlers[event]();
  assert.equal(selector.value,'parking-main');
 }
 assert.equal(closed,1);
});

test('Custom print titles survive layout rendering and are treated as plain text',()=>{
 const {parseHTML}=require('linkedom'),title='Лифты <ГК> & Грязелечебница';
 for(const mode of ['gantt','cut','facts','dynamics']){
  const {document}=parseHTML(R.html(pages(full),{...options,mode,printTitleOverride:title}));
  const heading=document.querySelector('[data-auto-print-title]');
  assert.equal(heading.textContent,title);
  assert.equal(heading.dataset.autoPrintTitle,options.title);
  assert.equal(heading.children.length,0);
 }
});

test('Comments print on demand in Gantt, facts and baseline cuts with aligned columns',()=>{
 const {parseHTML}=require('linkedom'),note='Проверить <схему>\nПосле монтажа';
 const rows=[{...full[1],comment:note}];
 for(const o of [
  {...options,mode:'gantt'},{...options,mode:'gantt',compactWorkNames:false},
  {...options,mode:'facts'},{...options,mode:'cut'}
 ])for(const showComment of [false,true]){
  const {document}=parseHTML(R.html(pages(rows),{...o,showComment}));
  const table=document.querySelector('table');
  assert.equal(table.querySelectorAll('thead th').length,table.querySelectorAll('tbody td').length);
  assert.equal([...table.querySelectorAll('thead th')].some(th=>th.textContent==='Комментарий'),showComment);
  assert.equal(table.querySelector('.report-comment')?.textContent,showComment?note:undefined);
 }
});

test('Printed Gantt and baseline cut omit the baseline caption',()=>{
 const rows=[{id:'w',name:'Работа',start:'2026-11-18',finish:'2026-11-20',baseStart:'2026-11-17',baseFinish:'2026-11-19'}];
 const opts={title:'Пример',paper:'A3',today:'2026-11-20',baseline:'Название базы'};
 const start=Date.UTC(2026,10,17),end=Date.UTC(2026,10,24);
 const pages=[{rows,start,end}];
 for(const mode of ['gantt','cut']){
  const html=R.html(pages,{...opts,mode});
  assert.doesNotMatch(html,/Базовый план:|Название базы/);
  assert.match(html,/Работа/);
 }
});

test('A combined cut honors a typed title equal to the schedule title through pagination and resets to page titles',()=>{
 const {parseHTML}=require('linkedom'),fs=require('node:fs'),vm=require('node:vm');
 const {document}=parseHTML('<div id="toolbar"></div>'),window={};
 vm.runInNewContext(fs.readFileSync(require.resolve('./print-title.js'),'utf8'),{window});
 const o={...options,mode:'dynamics',combinedPrint:true,title:'Кладка'};
 const sheets=[{...pages(full)[0],combinedTitle:'Оставшаяся кладка'},{...pages(full)[0],combinedTitle:'Инж.здания'}];
 const titles=()=>[...parseHTML(R.html(sheets,o)).document.querySelectorAll('h1')].map(h=>h.textContent);
 const controls=window.GPR_PRINT_TITLE.mount(document.getElementById('toolbar'),{
  size:15,defaultTitle:'Оставшаяся кладка',allowAutomatic:true,
  onChange:title=>{o.printTitleOverride=title;}
 });
 const field=controls.querySelector('input[type=text]'),slider=controls.querySelector('input[type=range]');
 assert.equal(field.value,'');
 assert.deepEqual(titles(),['Оставшаяся кладка','Инж.здания']);
 field.value='Кладка';
 field.oninput();
 assert.deepEqual(titles(),['Кладка','Кладка']);
 slider.value='18';
 slider.oninput();
 assert.deepEqual(titles(),['Кладка','Кладка']);
 controls.querySelector('button').onclick();
 assert.deepEqual(titles(),['Оставшаяся кладка','Инж.здания']);
});

test('Automatic print spacing is capped on short sheets and tapers on dense sheets',()=>{
 const short=R.autoSpacing([8,10,8,8],2,75,220,1);
 assert.equal(short.growth,.3);
 assert.equal(short.gap,3);
 const medium=R.autoSpacing(Array(15).fill(10),5,170,220,1);
 assert(medium.growth>0&&medium.growth<short.growth);
 assert(medium.gap>0&&medium.gap<short.gap);
 assert(150*medium.growth+5*medium.gap<=(220-170)/2);
 assert.deepEqual(R.autoSpacing([8,8],4,215,220,1),{growth:0,gap:0});
 assert.deepEqual(R.autoSpacing([8,8],4,230,220,1),{growth:0,gap:0});
});

test('A Monday status line sits inside Monday, and Sunday only keeps its weekend highlight',()=>{
 const {parseHTML}=require('linkedom'),start=Date.UTC(2026,11,6),end=Date.UTC(2026,11,7),today='2026-12-07';
 const daily=R.calendarScale(start,end,{...options,calendarDetail:'day',today});
 const {document}=parseHTML('<main>'+daily.days+'</main>');
 assert.match(document.querySelector('.report-day-current').textContent,/^7пн$/);
 assert.match(document.querySelector('.report-sunday-date').textContent,/^6вс$/);
 assert.equal(document.querySelector('.report-today'),null);
 const weekly=R.calendarScale(start,end,{...options,calendarDetail:'week',today});
 assert.match(weekly.days,/left:75%.*07\.12\.2026/);
 assert.match(R.calendarArtwork(start,end,{...options,today},'test').defs,/x1="750" x2="750"[^>]+stroke="#cf3030"/);
});

test('Calendar work covers the displayed finish date inclusive',()=>{
 const span=R.calendarSpan('2026-12-08T08:00:00','2026-12-20T00:00:00');
 assert.deepEqual(span,{start:Date.UTC(2026,11,8),end:Date.UTC(2026,11,21)});
 assert.deepEqual(R.calendarSpan('2026-12-20','2026-12-20'),{start:Date.UTC(2026,11,20),end:Date.UTC(2026,11,21)});
 assert.equal(R.calendarSpan('2026-12-20',null),null);
 assert.equal(R.calendarSpan('2026-12-20','2026-12-19'),null);
});

test('Dense cuts use a small share of remaining space even close to the page budget',()=>{
 const rows=Array(37).fill(5),groups=6,table=260,budget=265,unit=1;
 const {growth,gap}=R.autoSpacing(rows,groups,table,budget,unit,true);
 assert(growth>0&&growth<.03);
 assert(gap>0&&gap<1);
 assert(rows.reduce((total,row)=>total+row*growth,0)+gap*groups<=5*.85);
 assert.deepEqual(R.autoSpacing(rows,groups,265,265,unit,true),{growth:0,gap:0});
});

test('Table-only printing keeps the dates across the full width and uses one horizontal period',()=>{
 const {parseHTML}=require('linkedom'),rows=[{...work('without-calendar',0),start:'2026-11-18',finish:'2026-11-20'}];
 for(const compactWorkNames of [true,false]){
  const o={...options,mode:'gantt',layout:'fit',compactWorkNames,orientation:'portrait',showGantt:false,dateLayout:'separate'};
  const pages=R.plan(rows,'2026-11-01','2026-12-01','A3',7,'gantt',1,o);
  assert.equal(pages.length,1);
  const {document}=parseHTML(R.html(pages,o));
  assert.equal(document.querySelector('.report-calendar, .report-grid, .report-calendar-art'),null);
  assert.match(document.querySelector('.report-current-dates').textContent,/18\.11\./);
  assert(Math.abs([...document.querySelectorAll('col')].reduce((n,c)=>n+parseFloat(c.style.width),0)-100)<.01);
 }
 assert.deepEqual(R.sheetSize('A4','portrait'),{width:190,height:277});
 assert.deepEqual(R.sheetSize('A3','portrait'),{width:277,height:400});
});

test('Printed critical bars and links are optional and percentages stay clear of arrows',()=>{
 const {parseHTML}=require('linkedom'),critical=require('./critical-path');
 global.GPR_CRITICAL_PATH=critical;
 const p={id:'a',type:'ОН',lag:0};
 const rows=[{...work('a',0),start:'2026-11-18',finish:'2026-11-18',progress:'40%'},
  {...work('b',1),start:'2026-11-19',finish:'2026-11-20',preds:[p],progress:'30%'}];
 const pages=[{rows,start:Date.UTC(2026,10,18),end:Date.UTC(2026,10,20)}];
 const o={...options,mode:'gantt',profile:'mockup-block2',mockupReadable:true,compactWorkNames:true,showLinks:false,showBarProgress:true,showProgress:false,showCriticalPath:true,
  criticalIds:new Set(['a','b']),criticalLinks:new Set([critical.edgeKey('a','b',p)])};
 const {document}=parseHTML(R.html(pages,o));
 assert.equal(document.querySelectorAll('.report-bar.report-critical').length,2);
 assert.equal(JSON.parse(document.querySelector('.report-deps').textContent)[1].preds[0].critical,true);
 assert.equal(document.querySelectorAll('.report-bar-progress').length,0);
 assert.equal(document.querySelector('.report-progress').textContent,'40%');

 const plain=parseHTML(R.html(pages,{...o,showCriticalPath:false})).document;
 assert.equal(plain.querySelector('.report-critical, .report-deps'),null);
 assert.equal(plain.querySelectorAll('.report-bar-progress').length,2);
 delete global.GPR_CRITICAL_PATH;
});

test('Printed critical links show where the path continues across sheets and outside the report',()=>{
 const {parseHTML}=require('linkedom'),critical=require('./critical-path');
 global.GPR_CRITICAL_PATH=critical;
 try{
  const first=Date.UTC(2026,10,18),last=Date.UTC(2026,10,20);
  const a={...work('a',0),num:21,start:'2026-11-18',finish:'2026-11-18'};
  const b={...work('b',1),num:22,start:'2026-11-19',finish:'2026-11-20',preds:[{id:'a',type:'ОН'}]};
  const edges=new Set([critical.edgeKey('a','b',b.preds[0])]);
  const o={...options,mode:'gantt',showCriticalPath:true,criticalIds:new Set(['a','b']),criticalLinks:edges,dependencyRows:[a,b]};
  const notes=(pages,settings=o)=>[...parseHTML(R.html(pages,settings)).document.querySelectorAll('.report-critical-note')].map(n=>n.textContent);
  assert.deepEqual(notes([{rows:[a],start:first,end:last},{rows:[b],start:first,end:last}]),[
   'Крит. путь → № 22 · лист 2','Крит. путь ← № 21 · лист 1']);
  assert.deepEqual(notes([{rows:[a,b],start:first,end:last}]),[]);
  assert.deepEqual(notes([{rows:[a,b],start:first,end:first},{rows:[a,b],start:first+86400000,end:last}]),[
   'Крит. путь → № 22 · лист 2','Крит. путь ← № 21 · лист 1']);
  assert.deepEqual(notes([{rows:[a,b],start:first,end:first}]),['Крит. путь → № 22 · вне периода, 19.11.2026']);
  assert.deepEqual(notes([{rows:[a],start:first,end:last}]),['Крит. путь → № 22 · вне выборки']);
  assert.deepEqual(notes([{rows:[a],start:first,end:last}],{...o,showGantt:false}),[]);
 }finally{
  delete global.GPR_CRITICAL_PATH;
 }
});

test('Critical appendix extends beyond the selected period and keeps report numbering',()=>{
 const {parseHTML}=require('linkedom'),critical=require('./critical-path');
 global.GPR_CRITICAL_PATH=critical;
 try{
  const a={...work('a',21),parent:'parent',start:'2026-11-18',finish:'2026-11-18'};
  const b={...work('b',22,[{id:a.id,type:'ОН'}]),start:'2026-11-19',finish:'2026-11-19',ms:true,milestone:true,criticalContext:'Земляные работы и анкеры · Захватка 3'};
  const c={...work('c',23),start:'2026-11-19',finish:'2026-11-19'};
  const rows=[b,c];rows.dependencyRows=[{id:'root',name:'Главный корпус',summary:true},{id:'parent',parent:'root',name:'Этаж 2',summary:true},a,b,c];
  const {document}=parseHTML('<html><head></head><body><main id="printRoot"></main></body></html>');
  const o={...options,mode:'gantt',start:b.start,end:b.finish,showCriticalPath:true,showCriticalAppendix:true,
   criticalTarget:b.id,criticalIds:new Set([a.id,b.id]),criticalLinks:new Set([critical.edgeKey(a.id,b.id,b.preds[0])])};
  assert.equal(R.prepare(document,rows,o),2);
  const [main,appendix]=document.querySelectorAll('.report-page');
  const ids=p=>[...p.querySelectorAll('tr[data-report-id]')].map(tr=>tr.dataset.reportId);
  assert.deepEqual(ids(main),['b','c']);
  assert.deepEqual(ids(appendix),['a','b']);
  assert.deepEqual([...appendix.querySelectorAll('.report-zone')].map(el=>el.textContent),['Главный корпус · Этаж 2','Земляные работы и анкеры · Захватка 3']);
  assert(main.querySelector('.report-ms.report-critical'));
  assert.equal(main.querySelector('.report-critical-note, .report-deps'),null);
  assert(appendix.classList.contains('report-critical-appendix'));
  assert.match(appendix.textContent,/Целевая веха · Работа 22/);
  assert.match(appendix.textContent,/18\.11\.2026 — 19\.11\.2026/);
  assert.match(main.querySelector('footer').textContent,/Лист 1 из 2/);
  assert.match(appendix.querySelector('footer').textContent,/Лист 2 из 2/);
  assert(JSON.parse(appendix.querySelector('.report-deps').textContent)[1].preds[0].critical);
  assert.equal(R.prepare(document,rows,{...o,showCriticalAppendix:false}),1);
  assert(document.querySelector('.report-critical-note'));
 }finally{
  delete global.GPR_CRITICAL_PATH;
 }
});

test('Schedule print distinguishes nested headings and can flatten to work rows only',()=>{
 const {parseHTML}=require('linkedom'),start='2026-12-01',end='2026-12-07';
 const rows=[{id:'main',name:'Раздел',summary:true},{id:'inner',parent:'main',name:'Группа',summary:true},
  {id:'work',parent:'inner',name:'Работа',category:'row-engineering',start,finish:end}];
 const o={mode:'gantt',title:'Печать',start,end,showRowTint:true,compactWorkNames:true,dateLayout:'separate'};
 for(const id of ['facade-main','finishing-main','parking-main','mockup-block2','lifts-main','gpr-future']){
  const doc=parseHTML('<html><head></head><body><main id="printRoot"></main></body></html>').document;
  R.prepare(doc,rows,{...o,profile:id});
  assert.equal(doc.querySelector('#printRoot').dataset.rowTint,'1');
  assert(doc.querySelector('[data-report-id=main]').classList.contains('report-group-primary'));
  assert(doc.querySelector('[data-report-id=inner]').classList.contains('report-group-nested'));
  assert(doc.querySelector('[data-report-id=work] .report-current-dates'));
  R.prepare(doc,rows,{...o,profile:id,onlyWorkRows:true});
  assert.deepEqual([...doc.querySelectorAll('tr[data-report-id]')].map(tr=>tr.dataset.reportId),['work']);
 }
});

test('Print logo follows each eligible footer after preview pages are rebuilt',()=>{
 const {parseHTML}=require('linkedom');
 const {document}=parseHTML('<main id="printRoot"><button id="print">Печать</button></main>');
 const root=document.querySelector('main');
 const page=(name,classes='')=>`<section class="report-page ${classes}"><header><h1>${name}</h1><div class="report-period">Интервал</div></header>
  <footer><span>Легенда</span><span>Лист</span></footer></section>`;
 const markup=page('График')+page('Критический путь','report-critical-appendix')+page('Скрытая шапка','no-report-header');
 R.replacePages(root,markup);
 R.mountPrintLogo(root,document.getElementById('print'));
 const toggle=document.getElementById('reportShowLogo');
 assert.equal(root.querySelectorAll('.report-footer-branded').length,2);
 assert.equal(root.querySelectorAll('.report-logo').length,0);
 toggle.checked=true;
 toggle.onchange();
 assert.equal(root.querySelectorAll('.report-footer-branded > .report-logo').length,2);
 assert.equal(root.querySelectorAll('header .report-logo').length,0);
 R.replacePages(root,markup);
 assert.equal(root.querySelectorAll('.report-footer-branded > .report-logo').length,2);
 toggle.checked=false;
 toggle.onchange();
 assert.equal(root.querySelectorAll('.report-logo').length,0);
 assert.equal(root.querySelectorAll('.report-footer-branded').length,2);
});

test('Print legends group each swatch with its own label',()=>{
 const {parseHTML}=require('linkedom');
 const {document}=parseHTML('<main></main>');
 const rows=[{id:'facade',name:'Фасад',category:'row-facade',start:'2026-12-01',finish:'2026-12-07'},
  {id:'glass',name:'Монтаж окон',category:'row-glazing',start:'2026-12-01',finish:'2026-12-07'}];
 const opts={mode:'gantt',title:'Печать',showCriticalPath:true,criticalIds:new Set(['glass'])};
 const host=document.querySelector('main');
 const pages=R.plan(rows,'2026-12-01','2026-12-07');
 const labels=()=>{
  const keys=[...host.querySelectorAll('footer .report-key')];
  return keys.map(key=>{
   assert(key.parentElement.classList.contains('report-legend-item'));
   return key.nextElementSibling.textContent;
  });
 };
 host.innerHTML=R.html(pages,opts);
 assert.deepEqual(labels(),['Фасад','Светопрозрачные конструкции','Базовый план','Веха','Критический путь']);
 host.innerHTML=R.html(pages,{...opts,showGantt:false});
 assert.deepEqual(labels(),['Фасад','Светопрозрачные конструкции']);
 assert(host.querySelector('footer .report-legend-row-tint'));
});
