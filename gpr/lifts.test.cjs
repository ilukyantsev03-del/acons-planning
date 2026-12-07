'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('./mockup-core');
const calendar={days:Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,[['00:00','24:00']]])),exceptions:[]};
const fixture=()=>({settings:{allowUnscheduled:true,keepPlanOnActual:true,inclusiveDuration:true,minutesPerDay:1440,defaultCalendar:'c',calendars:{c:calendar}},tasks:[{id:'g',summary:true,parent:null,preds:[],percent:0},{id:'a',parent:'g',summary:false,start:'2026-11-01T00:00:00',finish:'2026-11-03T00:00:00',dur:3,workMinutes:2880,calendar:'c',percent:0,preds:[]},{id:'b',parent:'g',summary:false,start:'2026-11-04T00:00:00',finish:'2026-11-05T00:00:00',actualStart:'2026-10-30T00:00:00',dur:2,workMinutes:1440,calendar:'c',percent:0,preds:[{id:'a',type:'ОН',lag:1}]},{id:'u',parent:'g',summary:false,start:null,finish:null,dur:null,workMinutes:0,calendar:'c',percent:0,preds:[]}]});
test('unscheduled rows stay undated and do not erase group dates',()=>{const d=fixture();C.rollup(d);C.validate(d);assert.equal(d.tasks[0].start,'2026-11-01T00:00:00');assert.equal(d.tasks[0].finish,'2026-11-05T00:00:00');assert.equal(d.tasks[3].start,null);assert.equal(C.date(null),'');assert.throws(()=>C.validate({...d,settings:{...d.settings,allowUnscheduled:false}}));});
test('inclusive plan cascade keeps actual dates separate',()=>{const old=fixture();C.rollup(old);const d=C.copy(old);d.tasks[1].dur=4;d.tasks[1].workMinutes=4320;d.tasks[1].finish=C.addWork(d.tasks[1].start,4320,calendar);C.cascade(old,d,'a');assert.equal(d.tasks[1].finish,'2026-11-04T00:00:00');assert.equal(d.tasks[2].start,'2026-11-05T00:00:00');assert.equal(d.tasks[2].finish,'2026-11-06T00:00:00');assert.equal(d.tasks[2].actualStart,'2026-10-30T00:00:00');});
test('an undated predecessor does not manufacture a date',()=>{const d=fixture();d.tasks[1].preds=[{id:'u',type:'ОН',lag:1}];C.rollup(d);C.validate(d);assert.equal(C.required(d.tasks[1],Object.fromEntries(d.tasks.map(t=>[t.id,t])),d.settings),null);});

test('Only an explicitly fixed baseline replaces the configured baseline',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const js=fs.readFileSync(__dirname+'/mockup.js','utf8');
 const start=js.indexOf('async function loadBaselines'),end=js.indexOf('async function stateOn',start);
 const source='baseline-source',recent='baseline-12345678-1234-4321-8765-123456789abc',active='baseline-current';
 const list=[{id:recent,label:'Новая база'},{id:source,label:'Исходный Excel'}],selector={value:source};
 const chain={select(){return this;},eq(key,value){if(key==='id')this.id=value;return this;},in(key,ids){this.ids=ids;return this;},single(){return {data:{state:{id:this.id}},version:1};},then(resolve){resolve(list.filter(row=>this.ids.includes(row.id)));}};
 const ctx={sid:'lifts-main',live:{settings:{initialBaseline:source}},base:null,baseVersion:null,loadedBaselineId:'',
  client:{from:()=>chain},response:async q=>q,$:()=>selector,esc:s=>s};
 vm.runInNewContext(js.slice(start,end),ctx);

 await ctx.loadBaselines();
 assert.equal(selector.value,source);
 assert.doesNotMatch(selector.innerHTML,/Новая база/);

 ctx.live.settings.initialBaseline=recent;
 await ctx.loadBaselines();
 assert.equal(selector.value,recent);

 list.push({id:active,label:'Действующая база'});
 await ctx.loadBaselines();
 assert.equal(selector.value,active);
 assert.deepEqual(ctx.base,{id:active});
 assert.doesNotMatch(selector.innerHTML,/Исходный Excel|Новая база/);

 list.splice(0,1);
 list.pop();
 await ctx.loadBaselines();
 assert.equal(selector.value,source);
});
