'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {analyse,edgeKey}=require('./critical-path');
const task=(id,start,finish,preds=[],extra={})=>({id,name:id,start,finish,preds:preds.map(p=>typeof p==='string'?{id:p,type:'ОН'}:p),...extra});
const gap=(source,target,p)=>target.start-(p.type==='НН'?source.start:source.finish+1)-(+p.lag||0);

test('The longest branch drives a milestone, independently of its contractual deadline',()=>{
 const rows=[task('a',1,5),task('b',6,10,['a']),task('short',1,7),task('delivery',11,11,['b','short'],{milestone:true}),
  task('unlinked',4,8),task('other milestone',13,13)];
 const result=analyse(rows,{target:'delivery',deadline:9,gap});
 assert.equal(result.forecast,11);
 assert.equal(result.deadline,9);
 assert.deepEqual([...result.critical].sort(),['a','b','delivery']);
 assert.equal(result.reserve.get('short'),3);
 assert.deepEqual(result.unchecked.map(t=>t.id),['unlinked']);
 assert.equal(result.links.size,2);
});
test('Both equally long branches and only binding links are highlighted',()=>{
 const rows=[task('a',1,3),task('b',1,3),task('c',4,6,['a','b',{id:'a',type:'НН',lag:1}])];
 const result=analyse(rows,{gap});
 assert.equal(result.links.size,2);
 assert.equal(result.links.has(edgeKey('a','c',{type:'НН',lag:1})),false);
 assert.deepEqual([...result.critical].sort(),['a','b','c']);
});
test('No chain is fabricated for disconnected tasks',()=>{
 const result=analyse([task('a',1,8),task('b',7,12)],{gap});
 assert.equal(result.forecast,12);
 assert.deepEqual(result.unchecked.map(t=>t.id),['a','b']);
 assert.equal(result.critical.size,0);
});
test('Completed works, impossible links and undated tasks are treated separately',()=>{
 const rows=[task('done',1,3,[],{complete:true}),task('current',4,6,['done','missing']),task('undated',null,null)];
 const result=analyse(rows,{gap});
 assert.deepEqual([...result.critical],['current']);
 assert.equal(result.invalid,1);
 assert.deepEqual(result.unchecked.map(t=>t.id),['undated']);
});
