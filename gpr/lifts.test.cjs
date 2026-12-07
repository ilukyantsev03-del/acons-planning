'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('./mockup-core');
const calendar={days:Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,[['00:00','24:00']]])),exceptions:[]};
const fixture=()=>({settings:{allowUnscheduled:true,keepPlanOnActual:true,inclusiveDuration:true,minutesPerDay:1440,defaultCalendar:'c',calendars:{c:calendar}},tasks:[{id:'g',summary:true,parent:null,preds:[],percent:0},{id:'a',parent:'g',summary:false,start:'2026-11-01T00:00:00',finish:'2026-11-03T00:00:00',dur:3,workMinutes:2880,calendar:'c',percent:0,preds:[]},{id:'b',parent:'g',summary:false,start:'2026-11-04T00:00:00',finish:'2026-11-05T00:00:00',actualStart:'2026-10-30T00:00:00',dur:2,workMinutes:1440,calendar:'c',percent:0,preds:[{id:'a',type:'ОН',lag:1}]},{id:'u',parent:'g',summary:false,start:null,finish:null,dur:null,workMinutes:0,calendar:'c',percent:0,preds:[]}]});
test('unscheduled rows stay undated and do not erase group dates',()=>{const d=fixture();C.rollup(d);C.validate(d);assert.equal(d.tasks[0].start,'2026-11-01T00:00:00');assert.equal(d.tasks[0].finish,'2026-11-05T00:00:00');assert.equal(d.tasks[3].start,null);assert.equal(C.date(null),'');assert.throws(()=>C.validate({...d,settings:{...d.settings,allowUnscheduled:false}}));});
test('inclusive plan cascade keeps actual dates separate',()=>{const old=fixture();C.rollup(old);const d=C.copy(old);d.tasks[1].dur=4;d.tasks[1].workMinutes=4320;d.tasks[1].finish=C.addWork(d.tasks[1].start,4320,calendar);C.cascade(old,d,'a');assert.equal(d.tasks[1].finish,'2026-11-04T00:00:00');assert.equal(d.tasks[2].start,'2026-11-05T00:00:00');assert.equal(d.tasks[2].finish,'2026-11-06T00:00:00');assert.equal(d.tasks[2].actualStart,'2026-10-30T00:00:00');});
test('an undated predecessor does not manufacture a date',()=>{const d=fixture();d.tasks[1].preds=[{id:'u',type:'ОН',lag:1}];C.rollup(d);C.validate(d);assert.equal(C.required(d.tasks[1],Object.fromEntries(d.tasks.map(t=>[t.id,t])),d.settings),null);});

test('Saved baselines reopen in one schedule and an explicit older selection is remembered',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const js=fs.readFileSync(__dirname+'/mockup.js','utf8');
 const start=js.indexOf('const baselinePreferenceKey'),end=js.indexOf('async function stateOn',start);
 const source='baseline-source',recent='baseline-12345678-1234-4321-8765-123456789abc',records=new Map,selector={value:''};
 const list=[{id:recent,label:'Новая база'},{id:source,label:'Исходный Excel'}];
 const chain={select(){return this;},eq(key,value){if(key==='id')this.id=value;return this;},like(){return this;},order(){return list;},single(){return {data:{state:{id:this.id}},version:1};}};
 function open(schedule){
  selector.value='';
  const ctx={sid:schedule,live:{settings:{initialBaseline:source}},base:null,baseVersion:null,loadedBaselineId:'',
   client:{from:()=>chain},response:async q=>q,$:()=>selector,esc:s=>s,fmt:()=>'',localStorage:{getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)}};
  vm.runInNewContext(js.slice(start,end),ctx);
  return ctx;
 }
 const lifts=open('lifts-main');
 await lifts.loadBaselines();
 assert.equal(selector.value,recent);
 await lifts.chooseBaseline(source);
 await open('lifts-main').loadBaselines();
 assert.equal(selector.value,source);
 await open('parking-main').loadBaselines();
 assert.equal(selector.value,recent);
 await lifts.loadBaselines(recent);
 assert.equal(selector.value,recent);
});
