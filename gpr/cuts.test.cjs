const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('./cuts.js'),R=require('./report.js');
const t=(id,finish,parent='group')=>({id,name:id,start:'2026-11-01',finish,parent});
const base=[t('work','2026-11-01')],before=[{id:'group',name:'Раздел',summary:true,parent:null},t('work','2026-11-04')],after=[{id:'group',name:'Раздел',summary:true,parent:null},t('work','2026-11-11')];
test('One baseline for both dates; worsening has positive sign',()=>{const r=C.comparison(before,after,base,[],'2026-11-17','2026-11-20');assert.equal(r[1].was,3);assert.equal(r[1].now,10);assert.equal(r[1].change,7);assert.equal(r[0].change,7);});
test('Correction separates five-day estimate error from two-day movement; originals immutable',()=>{const edits=[{day:'2026-11-17',taskId:'work',start:'2026-11-01',finish:'2026-11-09',reason:'Ошибка прогноза'}];const r=C.comparison(before,after,base,edits,'2026-11-17','2026-11-20');assert.equal(r[1].was,8);assert.equal(r[1].now,10);assert.equal(r[1].change,2);assert.equal(r[1].correctionDelta,5);assert.equal(r[0].change,2);assert.equal(before[1].finish,'2026-11-04');assert.equal(C.comparison(before,after,base,edits,'2026-11-17','2026-11-20',false)[1].change,7);});
test('Latest correction wins; revocation restores original; each day independent',()=>{const edits=[{day:'2026-11-17',taskId:'work',finish:'2026-11-09'},{day:'2026-11-20',taskId:'work',finish:'2026-11-10'},{day:'2026-11-17',taskId:'work',revoked:true}];const r=C.comparison(before,after,base,edits,'2026-11-17','2026-11-20');assert.equal(r[1].was,3);assert.equal(r[1].now,9);assert.equal(r[1].change,6);});
test('Added, deleted and no-baseline rows have no invented zero deviations',()=>{const rows=C.comparison([t('removed','2026-11-02')],[t('added','2026-11-03')],[],[],'2026-11-17','2026-11-20');assert(rows[0].added);assert(rows[1].removed);assert(rows.every(r=>r.change===null&&r.was===null&&r.now===null));});
test('Print 1 or 2 pages without time-strip duplication; dates optional; corrected values only',()=>{global.GPR_CUTS=C;const rows=C.comparison([...before,t('work2','2026-11-05')],[...after,t('work2','2026-11-12')],[...base,t('work2','2026-11-01')],[{taskId:'work',day:'2026-11-17',finish:'2026-11-09',reason:'Ошибка'}],'2026-11-17','2026-11-20');for(const n of [1,2]){const opts={mode:'dynamics',paper:'A3',title:'Фасады',baseline:'База',start:'2026-11-17',end:'2026-11-20',firstDate:'2026-11-17',secondDate:'2026-11-20',span:4,targetPages:n,adjusted:true,hasAdjustments:true};const pages=R.plan(rows,opts.start,opts.end,opts.paper,opts.span,opts.mode,n),html=R.html(pages,opts);assert.equal(pages.length,n);assert(html.includes('Улучшение')||html.includes('Ухудшение'));assert.doesNotMatch(html,/уточнёнными оценками|исходно|Ошибка/);assert(html.includes('Базовое окончание'));assert.equal(pages.flatMap(p=>p.rows).filter(t=>!t.summary).length,2);assert(!R.html(pages,{...opts,showCutDates:false}).includes('Окончание на 17.11.2026'));}});
test('History boundary rejects prehistory and reversed date intervals',()=>{assert.throws(()=>C.validateDates('2026-11-16','2026-11-20'));assert.throws(()=>C.validateDates('2026-11-20','2026-11-17'));C.validateDates('2026-11-17','2026-11-20');});
test('Future graphs route by profile; known graphs use no extra lookup',async()=>{let queries=0;const client={from(){queries++;return{select(){return this},eq(){return this},async single(){return{data:{profile:'mockup'}}}}}};assert((await C.scheduleUrl(client,'future-schedule')).startsWith('mockup.html'));assert.equal(queries,1);assert((await C.scheduleUrl(client,'facade-main')).startsWith('./'));assert((await C.scheduleUrl(client,'lifts-main')).startsWith('mockup.html'));assert.equal(queries,1);});
test('Reset baseline excludes earlier edition without a history RPC; other schedules retain 17 November',async()=>{assert.equal(C.historyFloor({historyStart:'2026-11-20'}),'2026-11-20');assert.equal(C.historyFloor({}),'2026-11-17');let calls=0;const controller={historyStart:'2026-11-20',o:{client:{rpc(){calls++;throw Error('old edition must not load')}},id:()=> 'facade-main'}};assert.equal((await C.Controller.prototype.state.call(controller,'2026-11-17')).available,false);assert.equal(calls,0);const rows=C.comparison(after,after,after,[],'2026-11-20','2026-11-20');assert(rows.every(t=>t.was===0&&t.now===0&&t.change===0));});
test('Calendar has month, every day and weekday; Sunday red; cells independent of date scale',()=>{const start='2026-11-01',end='2026-11-30',p=[{start:Date.parse(start),end:Date.parse(end),rows:[t('work',end)]}],o={mode:'gantt',title:'График',start,end,paper:'A3',compactWorkNames:true,calendarDetail:'day',showGrid:true};const html=R.html(p,o);assert.equal((html.match(/class="report-day(?: report-sunday-date)?"/g)||[]).length,30);assert.equal((html.match(/class="report-gridline"/g)||[]).length,29);assert(html.includes('1<small>вс</small>'));assert(html.includes('30<small>пн</small>'));assert(!R.html(p,{...o,showGrid:false}).includes('class="report-gridline"'));const weekly=R.html(p,{...o,calendarDetail:'week'});assert(weekly.includes('02.11'));assert.equal((weekly.match(/class="report-gridline"/g)||[]).length,29);assert.equal(R.calendarScale(Date.parse(start),Date.parse('2027-05-31'),{...o,calendarDetail:'auto'}).detail,'month');});
test('Print keeps finish-only date and supports four separate plan dates',()=>{const row={...t('finish-only','2026-11-22'),start:null,baseStart:null,baseFinish:'2026-11-22'},p=[{start:Date.parse('2026-11-17'),end:Date.parse('2026-11-30'),rows:[row]}],o={mode:'gantt',title:'График',paper:'A3',compactWorkNames:true};assert(R.html(p,o).includes('— — 22.11.26'));const split=R.html(p,{...o,dateLayout:'separate'});for(const label of ['Текущее начало','Текущее окончание','Базовое начало','Базовое окончание'])assert(split.includes(label));});

test('Automatic 61-day calendar keeps daily cells and switches labels to readable weeks',()=>{const o={paper:'A3',compactWorkNames:true,calendarDetail:'auto'};assert.equal(R.calendarScale(Date.parse('2026-11-01'),Date.parse('2026-12-31'),o).detail,'week');});

test('Facade header renders every zoom with day labels without leaking a loop variable',()=>{const fs=require('node:fs'),vm=require('node:vm'),app=fs.readFileSync(__dirname+'/app.js','utf8'),code=app.slice(app.indexOf("  let mh='',dh='';"),app.indexOf('  // load strip'));for(const zoom of ['week','month','year']){const n=Date.parse('2026-11-01')/86400000,ctx={DAY:86400000,T0:n,T1:n+29,TODAY:n+1,ui:{zoom},px:26,dOf:d=>new Date(d*86400000),X:d=>(d-n)*26,MON:Array(12).fill('мес'),MONF:Array(12).fill('месяц')};vm.runInNewContext(code+';result={mh,dh};',ctx);assert(ctx.result.mh);if(zoom==='week'){assert(ctx.result.dh.includes('1<small>вс</small>'));assert.match(ctx.result.dh,/calendar-date-current[^>]+>2<small>пн/);}}});
test('Weighted metrics exclude summaries/milestones and treat blank progress as zero',()=>{const rows=[{id:'group',summary:true,progress:100},{id:'ms',milestone:true,progress:100},{id:'a',progress:'100%',baseStart:'2026-11-01',baseFinish:'2026-11-01',finish:'2026-11-02'},{id:'b',progress:'—',baseStart:'2026-11-01',baseFinish:'2026-11-09',finish:'2026-11-12'}];const m=R.metrics(rows);assert.equal(m.progress,10);assert.equal(m.count,2);assert.equal(m.late,2);assert.equal(m.shift,3);const previous=[{id:'a',progress:50},{id:'b',progress:0}];assert.equal(R.metrics(rows,{previous}).change,5);assert.equal(R.metrics(rows,{previous:previous.slice(0,1)}).change,null);assert.equal(R.metrics([...rows,rows[2]]).progress,10);});
test('Readable pagination cannot force hundreds of positions onto ten sheets; headers repeat, leaves do not',()=>{const rows=[{id:'g',summary:true,name:'Главный корпус · Блок 1 · Этаж 3'},...Array.from({length:250},(_,i)=>({id:String(i),parent:'g',name:'Монтаж инженерной системы '+i,context:'Зона 301',duration:10}))];const o={layout:'readable'},pages=R.plan(rows,'2026-11-01','2026-12-31','A3',61,'gantt',10,o);assert(pages.length>10);assert(pages.every(p=>p.rows.length<=22&&p.rows.some(t=>!t.summary)));assert.equal(pages.flatMap(p=>p.rows).filter(t=>!t.summary).length,250);assert(pages.slice(1).every(p=>p.rows[0].id==='g'&&p.rows[0].continued));const fit=R.plan(rows,'2026-11-01','2026-12-31','A3',61,'gantt',2,{layout:'fit'});assert.equal(fit.length,2);assert.equal(fit.flatMap(p=>p.rows).filter(t=>!t.summary).length,250);});
test('Compact floor headings remove hierarchy duplicates, preserve all works and respect section breaks',()=>{const rows=[{id:'root',summary:true,name:'ГК'},{id:'a',parent:'root',name:'Стяжка',sectionKey:'Блок 1 · Этаж 3',sectionTitle:'Главный корпус · Блок 1 · Этаж 3',progress:'50%',start:'2026-11-01',finish:'2026-11-10'},{id:'b',parent:'root',name:'Стяжка',sectionKey:'Блок 1 · Этаж 4',sectionTitle:'Главный корпус · Блок 1 · Этаж 4',progress:'0%',start:'2026-11-11',finish:'2026-11-20'}];const r=R.sectionRows(rows);assert.equal(r.filter(t=>t.summary).length,2);assert.equal(r.filter(t=>!t.summary).length,2);assert(r[0].name.includes('Этаж 3'));const pages=R.plan(r,'2026-11-01','2026-11-30','A3',30,'gantt',0,{layout:'readable',sectionBreaks:true});assert.equal(pages.length,2);assert(pages.every(p=>p.rows.length===2));});
test('Weekly grid is calm over long periods; explicit daily cells and metrics switch remain available',()=>{const rows=[{...t('w','2026-12-31'),progress:'50%'}],p=R.plan(rows,'2026-11-01','2026-12-31','A3',61),o={title:'Тест',compactWorkNames:true,paper:'A3',showGrid:true,gridDetail:'week',showMetrics:true,metrics:R.metrics(rows)};const h=R.html(p,o),n=(h.match(/class="report-gridline/g)||[]).length;assert(n<15&&n>5);assert(h.includes('report-metrics'));assert(h.includes('50%'));assert(!R.html(p,{...o,showMetrics:false}).includes('class="report-metrics"'));assert((R.html(p,{...o,gridDetail:'day'}).match(/class="report-gridline/g)||[]).length===60);});
test('Printing an interval preserves full group progress and dates',()=>{const rows=[{id:'g',summary:true,name:'Этаж',progress:'80%',start:'2026-10-01',finish:'2026-11-30'},{id:'old',parent:'g',name:'Завершённая',start:'2026-10-01',finish:'2026-10-10',baseStart:'2026-10-01',baseFinish:'2026-10-10',progress:'100%'},{id:'new',parent:'g',name:'Предстоящая',start:'2026-11-23',finish:'2026-11-30',baseStart:'2026-11-23',baseFinish:'2026-11-30',progress:'—'}];const r=R.filterRows(rows,{intervalOnly:true,start:'2026-11-23',end:'2026-12-31'});assert.equal(r.length,2);assert.equal(r[0].progress,'80%');assert.equal(r[0].start,'2026-10-01');assert.equal(r[0].finish,'2026-11-30');assert.equal(rows.length,3);});
test('Finishing merged floor header uses full section even when only unfinished work is printed',()=>{const full=[{id:'old',sectionKey:'f3',sectionTitle:'Этаж 3',progress:'100%',baseStart:'2026-10-01',baseFinish:'2026-10-10',start:'2026-10-01',finish:'2026-10-10'},{id:'new',sectionKey:'f3',sectionTitle:'Этаж 3',progress:'0%',baseStart:'2026-11-23',baseFinish:'2026-12-02',start:'2026-11-23',finish:'2026-12-02'}];const r=R.sectionRows([full[1]],full);assert.equal(r.length,2);assert.equal(r[0].progress,'50%');assert.equal(r[0].start,'2026-10-01');assert.equal(r[1].id,'new');});
test('Upper PDF metrics use complete semantic selection instead of the printable date subset',()=>{const full=[{id:'old',progress:'100%',baseStart:'2026-10-01',baseFinish:'2026-10-10'},{id:'new',progress:'0%',baseStart:'2026-11-23',baseFinish:'2026-12-02',start:'2026-11-23',finish:'2026-12-02'}],rows=[full[1]];rows.metricRows=full;const root={dataset:{},innerHTML:'',querySelectorAll:()=>[]},style={};const doc={getElementById:id=>id==='printRoot'?root:id==='printPageStyle'?style:null};const o={mode:'gantt',paper:'A3',start:'2026-11-23',end:'2026-12-31',title:'Тест',showMetrics:true,today:'2026-11-23'};R.prepare(doc,rows,o);assert.equal(o.metrics.progress,50);assert.equal(o.metrics.count,2);assert.equal(rows.length,1);});
test('Facade stage percentage includes completed work outside visible dates',()=>{const fs=require('node:fs'),vm=require('node:vm'),s=fs.readFileSync(__dirname+'/app.js','utf8'),code=s.slice(s.indexOf('function groups('),s.indexOf('function pctClass('));const tasks={old:{id:'old',name:'Завершено',stage:'s',_m:{pct:1}},next:{id:'next',name:'Остаток',stage:'s',_m:{pct:0}}},ctx={tasks,ui:{group:'stage'},S:{old:{s:1,f:10},next:{s:30,f:40}},stages:{s:{name:'Этап',order:1}},sortTasks:x=>x};vm.runInNewContext(code+';result=groups([tasks.next]);',ctx);assert.equal(ctx.result[0].percent,50);assert.equal(ctx.result[0].items.length,1);});
test('Complete metric selection bypasses date and completion visibility filters for all mockup-profile graphs',()=>{const fs=require('node:fs'),vm=require('node:vm'),s=fs.readFileSync(__dirname+'/mockup.js','utf8'),code=s.slice(s.indexOf('function workScope('),s.indexOf('function metrics(')),els={periodOnly:{checked:true},search:{value:''},groupFilter:{value:'g'},hideDone:{checked:true},lookAhead:{value:''},reportDate:{value:'2026-11-23'},rowMode:{value:'flat'}},ctx={shown:{tasks:[{id:'g',parent:null,name:'Группа',summary:true},{id:'old',parent:'g',name:'Завершено',percent:100,start:'2026-10-01',finish:'2026-10-10'},{id:'next',parent:'g',name:'Остаток',percent:0,start:'2026-11-23',finish:'2026-11-30'}]},$:id=>els[id],calendarPeriod:()=>({a:'2026-11-23',b:'2026-12-31'}),isLifts:()=>false,isFinishing:()=>false,isParking:()=>false,isCombined:()=>false,C:{progress:t=>t.percent||0},W:{accepts:()=>true,active:()=>false},window:{GPR_REPORT:R}};vm.runInNewContext(code+';shownRows=treeRows(true);fullRows=treeRows(true,false,true);',ctx);assert.equal(ctx.shownRows.length,1);assert.equal(ctx.fullRows.length,2);assert.equal(ctx.fullRows[0].t.id,'old');});


test('Compact comparison defaults to ten useful columns; details remain optional',()=>{assert.deepEqual(C.cutColumns().map(c=>c.key),['section','name','status','comment','start','finish','baseStart','baseFinish','now','was']);assert(C.cutColumns({showCutDates:true}).some(c=>c.key==='finishA'));assert(C.cutColumns({cutColumns:{change:true}}).some(c=>c.key==='change'));});
test('Compact dates use selected later state and baseline; missing history never becomes zero',()=>{const row=C.comparison([],after,base,[],'2026-11-17','2026-11-20')[1];assert(C.cutCell(row,'finish').includes('11.11.26'));assert(C.cutCell(row,'baseFinish').includes('01.11.26'));assert(C.cutCell(row,'was').includes('—'));assert(C.cutCell(row,'now').includes('bad'));});
test('Status follows explicit progress or actual evidence, not a past planned date',()=>{assert.equal(C.taskStatus({after:{start:'2020-01-01',percent:0}}).kind,'pending');assert.equal(C.taskStatus({after:{percent:25}}).kind,'running');assert.equal(C.taskStatus({after:{percent:100}}).kind,'done');assert.equal(C.taskStatus({after:{actualStart:'2026-11-01'}}).kind,'running');});
test('Comments escape markup and preserve adjustment disclosure',()=>{const row={name:'Work',after:{comment:'<script>bad()</script>',correction:{day:'2026-11-20',reason:'Уточнение'}}};const html=C.cutCell(row,'comment',{showCorrectionNotes:true});assert(!html.includes('<script>'));assert(html.includes('&lt;script&gt;'));assert(html.includes('Оценка уточнена'));assert(html.includes('20.11.26'));});
test('Compact print uses selected columns and full-width section separators',()=>{const rows=C.comparison(before,after,base,[],'2026-11-17','2026-11-20'),html=C.reportHtml([{rows}],{title:'Test',firstDate:'2026-11-17',secondDate:'2026-11-20',showMetrics:false,showOverallProgress:false});assert(html.includes('colspan="11"'));assert(html.includes('Комментарий'));assert(!html.includes('Окончание на 17.11.26'));assert(html.includes('cut-row-pending'));});


test('Dates print as four fields or two ranges on every schedule',()=>{
 const dates=cols=>cols.map(c=>c.key).filter(key=>['start','finish','baseStart','baseFinish','currentDates','baseDates'].includes(key));
 const separate=['start','finish','baseStart','baseFinish'];
 assert.deepEqual(dates(C.cutColumns()),separate);
 for(const combinedPrint of [false,true]){
  assert.deepEqual(dates(C.cutColumns({combinedPrint,compactDates:false})),separate);
  assert.deepEqual(dates(C.cutColumns({combinedPrint,compactDates:true})),['currentDates','baseDates']);
 }
});

test('Comments edit from the screen, stay plain in print, and synchronize legacy fields',()=>{
 const task={id:'w',name:'Работа',note:'старый',comment:'другой',finish:'2026-12-07'};
 C.setTaskComment(task,'<новый>');
 assert.equal(task.note,'<новый>');
 assert.equal(task.comment,'<новый>');
 const row={...task,after:task};
 assert.match(C.cutCell(row,'comment',{editComment:true}),/data-comment-cut="w"/);
 const printed=C.cutCell(row,'comment',{printCut:true});
 assert.match(printed,/&lt;новый&gt;/);
 assert.doesNotMatch(printed,/data-comment-cut/);
 C.setTaskComment(task,'');
 assert.equal(task.note,'');
 assert.equal(task.comment,'');
});

test('Historical adjustments are not applied by the controller without owner access',()=>{
 const input=Object.create(C.Controller.prototype);
 input.el=()=>({checked:true});
 input.o={canSeeAdjustments:()=>false};
 assert.equal(input.useAdjustments(),false);
 input.o.canSeeAdjustments=()=>true;
 assert.equal(input.useAdjustments(),true);
});

test('Readiness 100 and completed status update both fields without altering recorded facts',()=>{
 const core=require('./mockup-core');
 for(const change of [
  task=>C.setManualProgress(task,100),
  task=>C.setTaskStatus(task,'completed',35)
 ]){
  const task={status:'in_progress',vol:20,open:2,facts:{'2026-11-18':5},
   actualStart:'2026-11-17',progressMode:'volume',percent:35};
  change(task);
  assert.equal(task.status,'completed');
  assert.equal(task.progressMode,'percent');
  assert.equal(task.manualPercent,100);
  assert.equal(core.progress(task,'2026-11-20'),100);
  assert.equal(R.progressValue(task,'2026-11-20'),100);
  assert.deepEqual([task.actualStart,task.actualFinish,task.open,task.facts],['2026-11-17',undefined,2,{'2026-11-18':5}]);
  C.setManualProgress(task,65);
  assert.equal(task.status,'');
  assert.equal(C.taskStatus(task).kind,'running');
  assert.equal(core.progress(task),65);
 }
});

test('Saved discrepancies display completion consistently across current and future schedules',()=>{
 const core=require('./mockup-core');
 const legacy={status:'completed',progressMode:'volume',vol:10,facts:{}};
 assert.equal(R.progressValue(legacy),100);
 assert.equal(core.progress(legacy),100);
 const stale={status:'in_progress',progressMode:'percent',percent:100};
 assert.equal(C.taskStatus(stale).kind,'done');
 assert.match(C.statusOptions(stale),/value="completed" selected/);
 assert.equal(C.displayProgress(99.99),99.9);
 assert.equal(C.displayProgress(100),100);
});
