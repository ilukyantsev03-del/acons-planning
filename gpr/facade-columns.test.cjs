const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),C=require('./cuts.js'),R=require('./report.js');
const app=fs.readFileSync(__dirname+'/app.js','utf8');
test('Pace defaults off independently; hiding columns releases their full width',()=>{const html=fs.readFileSync(__dirname+'/index.html','utf8');for(const id of ['showActualRate','showPlannedRate'])assert(!html.match(new RegExp('<input[^>]+id="'+id+'"[^>]*>'))[0].includes('checked'));let width;const els={showActualRate:{checked:false},showPlannedRate:{checked:false},nameWidth:{value:460}},ctx={$:id=>els[id],ui:{crit:'off'},document:{body:{classList:{toggle(){}}},documentElement:{style:{setProperty:(k,v)=>width=parseInt(v)}}},window:{GPR_WORKSPACE:{quantity:()=>false}}};vm.runInNewContext(app.slice(app.indexOf('function updateRateColumns(){'),app.indexOf("for(const id of ['showActualRate'",app.indexOf('function updateRateColumns(){')))+';updateRateColumns();',ctx);const hidden=width;els.showActualRate.checked=true;ctx.updateRateColumns();assert.equal(width-hidden,80);els.showPlannedRate.checked=true;ctx.updateRateColumns();assert.equal(width-hidden,188);});
test('Readiness and status immediately follow name in facade rows and header',()=>{for(const a of ['body+=`<div class="row grp','body+=`<div class="row${ui.sel','<div class="ghead"><div class="corner">']){const s=app.slice(app.indexOf(a),app.indexOf('</div><div class="trk"',app.indexOf(a))>0?app.indexOf('</div><div class="trk"',app.indexOf(a)):app.indexOf('<div class="scale"',app.indexOf(a)));assert(s.indexOf('class="p')<s.indexOf('planned-rate'));assert(s.includes('facadeStatusCell')||s.includes('task-status'));}});
test('Saving pause affects only selected task status and preserves percent, dates and links',async()=>{
 const original={id:'w',dur:12,cons:'2026-11-01',manualPercent:30,progressMode:'percent',preds:[{id:'p'}]};
 let saved,editor;
 const ctx={gw:{},canWrite:true,dirty:false,tasks:{w:original},clone:x=>JSON.parse(JSON.stringify(x)),
  store:{save:async (kind,id,t)=>{assert.equal(kind,'task');assert.equal(id,'w');saved=t;},snapshot(){}},
  useData(){},compute(){},render(){},cuts:{cache:new Map},$:()=>({}),
  window:{GPR_CUTS:C,GPR_INLINE_EDITS:class{constructor(host,options){editor=options;}}}};
 const a=app.indexOf('const inlineEdits=new '),b=app.indexOf("gw.addEventListener('keydown'",a);
 vm.runInNewContext(app.slice(a,b),ctx);
 await editor.save({id:'w',field:'status'},'paused');
 assert.equal(saved.status,'paused');
 const {status,...rest}=saved;
 assert.deepEqual(rest,original);
 assert.equal(original.status,undefined);
 assert.equal(C.taskStatus({after:saved}).kind,'paused');
});

test('Explicit paused and not-started statuses take precedence over inferred readiness',()=>{assert.equal(C.taskStatus({after:{status:'paused',manualPercent:50,progressMode:'percent'}}).kind,'paused');assert.equal(C.taskStatus({after:{status:'СМР не начаты'}}).kind,'pending');});
test('Readable comparison pagination accounts for selected comments and font size; no work lost',()=>{const rows=[{id:'g',name:'Раздел',summary:true},...Array.from({length:50},(_,i)=>({id:'w'+i,parent:'g',name:'Работа '+i,after:{start:'2026-11-01',finish:'2026-12-01',comment:'Обоснование переноса '.repeat(15)},base:{finish:'2026-11-20'},now:11,was:0}))];const o={layout:'readable',firstDate:'2026-11-20',secondDate:'2026-11-30',cutFontSize:11},pages=R.plan(rows,'2026-11-20','2026-11-30','A3',11,'dynamics',0,o);assert(pages.length>2);assert.equal(pages.flatMap(p=>p.rows.filter(t=>!t.summary)).length,50);const simpler=R.plan(rows,'2026-11-20','2026-11-30','A3',11,'dynamics',0,{...o,cutColumns:{comment:false}});assert(simpler.length<pages.length);const h=R.html(pages,{...o,mode:'dynamics',paper:'A3',title:'Test'});assert(h.includes('--cut-font:11pt'));assert(h.includes('report-protect-font'));});
test('Shared screen preferences are isolated per graph including future schedules',()=>{const data=new Map;global.localStorage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};let id='facade-main';const c=Object.create(C.Controller.prototype);c.o={id:()=>id};c.restoreColumns();c.columns.comment=false;c.printColumns={...c.columns,progress:true};c.printFontSize=11;c.saveColumns();id='future-custom';c.restoreColumns();assert.equal(c.columns.comment,C.SCREEN_COLUMNS.comment);id='facade-main';c.restoreColumns();assert.equal(c.columns.comment,false);assert.equal(c.printColumns.progress,true);assert.equal(c.printFontSize,11);delete global.localStorage;});

test('Shared Gantt writes status without changing progress, dates or dependencies',async()=>{
 const mockup=fs.readFileSync(__dirname+'/mockup.js','utf8');
 const task={id:'w',name:'Работа',dur:4,start:'2026-12-01',percent:30,preds:[{id:'p'}]};
 let editor,saved;
 const window={GPR_CUTS:C,GPR_INLINE_EDITS:class{constructor(host,options){editor=options;}}};
 const ctx={window,$:()=>({}),render(){},owner:true,historical:false,dirty:false,busy:false,live:{tasks:[task]},
  C:{copy:x=>JSON.parse(JSON.stringify(x))},commit:async next=>saved=next.tasks[0],
  W:{asOf:()=> '2026-12-07'},esc:x=>x};
 const a=mockup.indexOf('const inlineEdits=new '),b=mockup.indexOf('function bindRows',a);
 vm.runInNewContext(mockup.slice(a,b),ctx);
 const cell=mockup.indexOf('function statusCell(t)'),end=mockup.indexOf('function percentCell',cell);
 vm.runInNewContext(mockup.slice(cell,end),ctx);
 assert.match(ctx.statusCell(task),/data-status="w"/);
 await editor.save({id:'w',field:'status'},'completed');
 assert.equal(saved.status,'completed');
 const {status,...rest}=saved;
 assert.deepEqual(rest,task);
 ctx.historical=true;
 assert.doesNotMatch(ctx.statusCell(task),/<select/);
 await assert.rejects(editor.save({id:'w',field:'status'},'paused'),/недоступна/);
});

test('Facade dates keep the current range and baseline distinct and calculate the finish shift',()=>{
 const start=app.indexOf('function facadeDateCells(');
 const ctx={fmt:n=>n==null?'—':'day '+n};
 vm.runInNewContext(app.slice(start,app.indexOf('function render(){',start)),ctx);
 const html=ctx.facadeDateCells(1,12,2,10);
 assert.match(html,/date-current"><b>Текущий<\/b><span>day 1 — day 12/);
 assert.match(html,/date-base"><b>База<\/b><span>day 2 — day 10/);
 assert.match(html,/facade-date-shift late">\+2 дн\./);
 assert.match(ctx.facadeDateCells(null,8,null,10),/facade-date-shift early">-2 дн\./);
 assert.match(ctx.facadeDateCells(1,12,null,null),/date-base"><b>База<\/b><span>—/);
});
