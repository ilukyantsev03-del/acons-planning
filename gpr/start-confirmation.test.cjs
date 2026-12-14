const test=require('node:test');
const assert=require('node:assert/strict');
const {needed,apply}=require('./start-confirmation.js');

const day='2026-12-14';
const start='2026-12-12';
const task={status:'not_started',start,finish:'2026-12-19',percent:0,facts:{}};
const needs=(fields={},plan=start,asOf=day,status='pending',progress=0)=>needed({...task,...fields},plan,asOf,status,progress);

test('Only due, unconfirmed work with no evidence of a start gets a reminder',()=>{
 assert.equal(needs(),true);
 assert.equal(needs({},day),true);
 assert.equal(needs({},'2026-12-15'),false);
 assert.equal(needs({},''),false);
 assert.equal(needs({},'2026-11-31'),false);
 assert.equal(needs({actualStart:start}),false);
 assert.equal(needs({actualFinish:day}),false);
 assert.equal(needs({facts:{[day]:1}}),false);
 assert.equal(needs({facts:{[day]:0}}),true);
 assert.equal(needs({summary:true}),false);
 assert.equal(needs({ms:true}),false);
 assert.equal(needs({},start,day,'running'),false);
 assert.equal(needs({},start,day,'paused'),false);
 assert.equal(needs({},start,day,'pending',10),false);
});

test('Pending confirmation applies to the current plan date and lasts until the next Moscow day',()=>{
 const updated={...task};
 apply(updated,'pending','',start,day);
 assert.equal(needs(updated),false);
 assert.equal(needs(updated,start,'2026-12-15'),true);
 assert.equal(needs(updated,'2026-12-13'),true);
});

test('Actual start sets the status and keeps progress, planned dates and daily quantities',()=>{
 const updated={...task,facts:{'2026-12-10':0}};
 assert.throws(()=>apply(updated,'actual','2026-12-15',start,day),/позже/);
 assert.equal(updated.actualStart,undefined);
 apply(updated,'actual','2026-12-10',start,day);
 assert.deepEqual(updated,{...task,facts:{'2026-12-10':0},status:'in_progress',actualStart:'2026-12-10'});
});

test('Rescheduling validates the new date before resetting the previous reminder confirmation',()=>{
 const updated={...task,startConfirmation:{day,start}};
 assert.throws(()=>apply(updated,'plan',start,start,day),/новую дату/);
 assert.deepEqual(updated.startConfirmation,{day,start});
 apply(updated,'plan','2026-12-17',start,day);
 assert.deepEqual(updated,task);
});
