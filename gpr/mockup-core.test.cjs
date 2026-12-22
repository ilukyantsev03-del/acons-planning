const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('./mockup-core');
const calendar={days:Object.fromEntries([1,2,3,4,5,6,7].map(d=>[d,[['01:00','11:00'],['13:00','23:00']]])),exceptions:[{from:'2026-12-31',to:'2027-01-08',working:false}]};
const settings={calendars:{c:calendar},defaultCalendar:'c',minutesPerDay:1200};
test('Two completed works out of 43 give 4.7 percent in every profile and printed floor headers',()=>{const F=require('./finishing-ui'),R=require('./report');for(const flavor of ['mockup','finishing','parking','lifts','future-profile']){const leaves=Array.from({length:43},(_,i)=>({id:'w'+i,parent:'g',summary:false,start:i<2?'2026-10-01':'2026-11-24',finish:i<2?'2026-10-30':'2026-11-25',percent:i<2?100:0,progressKnown:i<2,sectionKey:'floor',sectionTitle:'Этаж 3'})),data={settings:{flavor},tasks:[{id:'g',summary:true,parent:null},...leaves]};C.rollup(data);const g=data.tasks[0];assert.equal(g.percent,200/43);assert.equal(g.progressKnown,true);assert.equal(g.progressPartial,false);assert.equal(F.label(g,C.progress,n=>n.toFixed(1)),'4.7%');const printable=R.filterRows([{...g,progress:'4,7%'},...leaves],{intervalOnly:true,start:'2026-11-24',end:'2026-11-30'});assert.equal(printable[0].progress,'4,7%');const floor=R.sectionRows(printable,leaves).find(t=>t.summary);assert.equal(floor.progress,'4,7%');assert.equal(R.metrics(leaves).count,43);assert(R.metrics(leaves).progress<100);}});
test('A completely blank group shows 0 percent and preserves leaf source flags',()=>{const leaf={id:'a',parent:'g',percent:0,progressKnown:false,start:'2026-11-01',finish:'2026-11-02'},data={settings:{flavor:'finishing'},tasks:[{id:'g',summary:true,parent:null},leaf]};C.rollup(data);assert.equal(data.tasks[0].percent,0);assert.equal(data.tasks[0].progressKnown,true);assert.equal(leaf.progressKnown,false);assert.equal(C.progressStats([]).value,0);});
const task=(id,start,days=1,preds=[])=>({id,name:id,stage:'s',parent:null,summary:false,start,finish:C.addWork(start,days*1200,calendar),dur:days,workMinutes:days*1200,calendar:'c',percent:0,preds,order:1});
test('20 hour calendar crosses lunch, midnight and New Year exceptions',()=>{assert.equal(C.addWork('2026-11-16T08:00:00',1200,calendar),'2026-11-17T08:00:00');assert.equal(C.addWork('2026-12-30T08:00:00',1200,calendar),'2027-01-09T08:00:00');assert.equal(C.addWork('2027-01-09T08:00:00',-1200,calendar),'2026-12-30T08:00:00');});
test('all four dependency anchors and negative lags use working time',()=>{const a=task('a','2026-11-16T08:00:00',2);for(const[type,expected]of [['ОН','2026-11-18T08:00:00'],['НН','2026-11-16T08:00:00'],['ОО','2026-11-17T08:00:00'],['НО','2026-11-15T08:00:00']]){const b=task('b','2026-11-18T08:00:00',1,[{id:'a',type,lag:0}]);assert.equal(C.required(b,{a,b},settings),expected);}const b=task('b','2026-11-18T08:00:00',1,[{id:'a',type:'ОН',lag:-1}]);assert.equal(C.required(b,{a,b},settings),'2026-11-17T08:00:00');});
test('date edit propagates to unstarted successor, while actual start stays fixed',()=>{const a=task('a','2026-11-16T08:00:00'),b=task('b','2026-11-17T08:00:00',1,[{id:'a',type:'ОН',lag:0}]);const before={tasks:[a,b],settings};const after=C.copy(before);after.tasks[0].finish='2026-11-18T08:00:00';C.cascade(before,after,'a');assert.equal(after.tasks[1].start,'2026-11-18T08:00:00');const fixed=C.copy(before);fixed.tasks[0].finish='2026-11-18T08:00:00';fixed.tasks[1].actualStart=fixed.tasks[1].start;C.cascade(before,fixed,'a');assert.equal(fixed.tasks[1].start,b.start);});
test('new linked task calculates from predecessor and cycles are rejected',()=>{const a=task('a','2026-11-16T08:00:00'),before={tasks:[a],settings},after=C.copy(before);after.tasks.push(task('b','2026-11-10T08:00:00',1,[{id:'a',type:'ОН',lag:0}]));C.cascade(before,after,'b',true);assert.equal(after.tasks[1].start,a.finish);after.tasks[0].preds=[{id:'b',type:'ОН',lag:0}];assert.throws(()=>C.validate(after),/замкнутый/);});
test('comparison distinguishes added, removed, progress and dependency changes without inventing missing values',()=>{const a=task('a','2026-11-16T08:00:00'),b=task('b','2026-11-17T08:00:00'),before={tasks:[a,b]},after={tasks:[{...a,percent:25,preds:[{id:'new',type:'НН',lag:0}]},task('new','2026-11-18T08:00:00')]};const d=C.diff(after,before);assert.equal(d.find(t=>t.id==='a').delta,25);assert(d.find(t=>t.id==='a').linksChanged);assert(d.find(t=>t.id==='b').removed);assert.equal(d.find(t=>t.id==='new').delta,null);});
test('actual MPP: all leaf dates reproduce with source calendar and mean progress is preserved',{skip:!process.env.MOCKUP_FIXTURE},()=>{const d=require(process.env.MOCKUP_FIXTURE);assert.equal(d.tasks.length,129);assert.equal(d.tasks.filter(t=>t.summary).length,10);assert.equal(d.tasks.filter(t=>t.ms).length,24);assert.equal(d.tasks.reduce((n,t)=>n+t.preds.length,0),84);for(const t of d.tasks.filter(t=>!t.summary))assert.equal(C.time(C.addWork(t.start,t.workMinutes,d.settings.calendars[t.calendar])),C.time(t.finish),'task '+t.num);const x=C.copy(d);C.rollup(x);assert(Math.abs(x.tasks.find(t=>!t.parent).percent-46.075630252100844)<1e-8);assert(C.validate(d));});

test('archive timestamps accept PostgreSQL timezone offsets and microseconds',()=>{assert.equal(C.date('2026-11-16T17:34:23.123456+00:00'),'2026-11-16');assert.equal(C.time('2026-11-16T20:34:23+03:00'),C.time('2026-11-16T17:34:23Z'));assert.equal(C.time('2026-11-16T08:00:00'),C.time('2026-11-16T08:00:00Z'));});

test('nested group readiness includes every leaf; missing values are zero',()=>{const a={id:'a',parent:'g',percent:20,progressKnown:true,start:'2026-11-01',finish:'2026-11-02'},b={...a,id:'b',parent:'sub',percent:80},c={...a,id:'c',parent:'sub',progressKnown:false,percent:0},d={tasks:[{id:'g',summary:true,parent:null},{id:'sub',summary:true,parent:'g'},a,b,c],settings:{}};C.rollup(d);const g=d.tasks[0];assert.equal(g.percent,100/3);assert.equal(g.progressFilled,2);assert.equal(g.progressTotal,3);assert.equal(g.progressPartial,false);assert.equal(d.tasks[1].percent,40);assert.equal(c.progressKnown,false);});

test('parking includes missing readiness as zero in group averages',()=>{const d={settings:{flavor:'parking'},tasks:[{id:'g',parent:null,summary:true},{id:'a',parent:'g',start:'2026-11-01',finish:'2026-11-02',percent:100,progressKnown:true},{id:'b',parent:'g',start:'2026-11-01',finish:'2026-11-02',percent:0,progressKnown:false}]};C.rollup(d);assert.equal(d.tasks[0].percent,50);assert.equal(d.tasks[1].percent,100);assert.equal(d.tasks[2].percent,0);assert.equal(d.tasks[2].progressKnown,true);assert.equal(d.tasks[0].progressPartial,false);});

test('dated quantities exclude future days until the reporting date and roll up consistently',()=>{const t={id:'daily',vol:10,open:1,percent:0,progressMode:'volume',facts:{'2026-11-16':2,'2026-11-18':4}};assert.equal(C.progress(t,'2026-11-17'),30);assert.equal(C.progress(t,'2026-11-18'),70);t.factProgressOpening={from:'2026-11-18',percent:45};assert.equal(C.progress(t,'2026-11-17'),45);assert.equal(C.progress(t,'2026-11-18'),70);});


test('Removing the last predecessor keeps the manually chosen start and recalculates successors',()=>{
 const link=id=>[{id,type:'ОН',lag:0}];
 const a=task('a','2026-11-16T08:00:00'),b=task('b','2026-11-17T08:00:00',1,link('a'));
 b.constraintType='START_NO_EARLIER_THAN';
 b.constraintDate=b.start;
 const c=task('c','2026-11-18T08:00:00',1,link('b')),before={tasks:[a,b,c],settings};
 const edited={...b,...task('b','2026-11-20T08:00:00')},after={settings,tasks:[a,edited,{...c}]};
 C.cascade(before,after,'b',true);
 assert.deepEqual(edited.preds,[]);
 assert.equal(edited.start,'2026-11-20T08:00:00');
 assert.equal(after.tasks[2].start,edited.finish);
 assert.deepEqual(after.tasks[2].preds,link('b'));
});

test('A fixed start survives multiple links and unlock restores dependency scheduling',()=>{
 const first=task('first','2026-11-16T08:00:00');
 const second=task('second','2026-11-20T08:00:00');
 const links=[{id:first.id,type:'ОН',lag:0},{id:second.id,type:'НН',lag:0}];
 const pinned={...task('pinned','2026-11-18T08:00:00',1,links),startFixed:true};
 const afterPinned=task('next','2026-11-19T08:00:00',1,[{id:pinned.id,type:'ОН',lag:0}]);
 const before={tasks:[first,second,pinned,afterPinned],settings};
 const moved=C.copy(before);
 moved.tasks[1]=task('second','2026-11-23T08:00:00');
 C.cascade(before,moved,second.id);
 assert.equal(moved.tasks[2].start,pinned.start);
 assert.deepEqual(moved.tasks[2].preds,links);
 assert.equal(C.fixedStartConflict(moved.tasks[2],Object.fromEntries(moved.tasks.map(t=>[t.id,t])),settings),moved.tasks[1].start);
 const unlocked=C.copy(moved);
 delete unlocked.tasks[2].startFixed;
 C.cascade(moved,unlocked,pinned.id,true);
 assert.equal(unlocked.tasks[2].start,moved.tasks[1].start);
 assert.equal(unlocked.tasks[3].start,unlocked.tasks[2].finish);
});
