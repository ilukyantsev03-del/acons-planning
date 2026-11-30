const {test}=require('node:test');
const assert=require('node:assert/strict');
const V=require('./cut-volumes');
const R=require('./report');
require('./cuts');

const task={id:'174',num:174,direction:'Кладка',name:'Устройство кладки',unit:'м3',vol:60,
 baseStart:'2026-11-23',baseFinish:'2026-11-29',start:'2026-11-23',finish:'2026-11-29',
 facts:{'2026-11-28':12,'2026-11-29':2},open:40};
const from='2026-11-28',to='2026-11-29';

test('The plan excludes Sunday, and recorded Sunday fact still counts',()=>{
 const result=V.calculate([task],from,to);
 assert.deepEqual(result,{plan:10,fact:14,unit:'м³',mixed:false});
 assert.equal(V.metrics(result,{plan:57,fact:12.9}).percent,140);
});
test('Incomplete plan and fact independently fall back to manual entries',()=>{
 const noPlan=V.calculate([{...task,vol:null}],from,to);
 assert.equal(noPlan.plan,null);
 assert.equal(noPlan.fact,14);
 const noFact=V.calculate([{...task,facts:{'2026-11-29':2}}],from,to);
 assert.equal(noFact.plan,10);
 assert.equal(noFact.fact,null);
 const empty=V.calculate([{...task,vol:null,facts:{},unit:''}],from,to);
 const model=V.metrics(empty,{plan:57,fact:12.9,unit:'м³'});
 const html=V.table({...model,label:'Кладка'});
 assert.match(html,/>57 м³</);
 assert.match(html,/>12,9 м³</);
 assert.match(html,/>23%</);
 assert.equal(V.metrics(empty,{plan:0,fact:0}).percent,null);
 assert.equal(V.calculate([{...task,facts:{'2026-11-28':0}}],from,to).fact,0);
});
test('A group is counted once per task and mixed units are not added',()=>{
 const other={...task,id:'175',vol:30,facts:{'2026-11-28':5}};
 const rows=[task,other,{...task,id:'group',summary:true},{...task,id:'milestone',ms:true}];
 const selected=V.choices(rows).find(o=>o.id==='direction:Кладка').rows;
 assert.equal(selected.length,2);
 const totals=V.calculate(selected,from,to);
 assert.equal(totals.plan,15);
 assert.equal(totals.fact,19);
 assert.equal(V.calculate([task,{...other,unit:'м²'}],from,to).mixed,true);
});
test('Volume metrics print only on pages with selected works',()=>{
 const page=(...rows)=>({rows});
 const options={mode:'dynamics',paper:'A3',firstDate:from,secondDate:to,
  volumeMetrics:{ids:[task.id],label:'Кладка',plan:57,fact:12.9,percent:100*12.9/57,unit:''}};
 const html=R.html([page({...task,id:'other'}),page(task)],options);
 assert.equal((html.match(/class="cut-volume-table"/g)||[]).length,1);
 assert.match(html,/>23%</);
 assert.doesNotMatch(R.html([page(task)],{...options,volumeMetrics:null}),/cut-volume-table/);
});

test('Execution colors follow the displayed rounded percentage, with a neutral empty cell',()=>{
 const html=percent=>V.table({label:'Кладка',percent});
 for(const [percent,display,level] of [[0,0,'low'],[70.4,70,'low'],[70.5,71,'medium'],[95.4,95,'medium'],[95.5,96,'high'],[110,110,'high']]){
  assert.match(html(percent),new RegExp(`class="cut-volume-percent-${level}">${display}%<`));
 }
 assert.doesNotMatch(html(null),/cut-volume-percent-/);
});
