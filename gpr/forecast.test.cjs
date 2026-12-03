const {test}=require('node:test');
const assert=require('node:assert/strict');
const {calculate,parseMatrix}=require('./forecast-core');
const input={quantity:38,lot:1,flows:2,duration:17,gap:7,stagger:0,start:'2026-12-03',calendar:'all',transition:'start'};
test('38 chambers on two synchronized flows finish on day 143 with six active fronts',()=>{
 const r=calculate({...input,capacity:4});
 assert.deepEqual([r.jobs.length,r.lastStart+1,r.finish+1,r.peak,r.overload+1],[38,127,143,6,15]);
 assert.equal(r.jobs[19].start.offset,0);
});
test('Finish-to-start honors workdays, a stagger and the rate of the partial last lot',()=>{
 const r=calculate({...input,quantity:9,lot:4,basis:'rate',rate:2,gap:0,calendar:'weekdays',transition:'finish',stagger:2,start:'2026-12-04'});
 assert.deepEqual(r.jobs.map(j=>[j.amount,j.days,j.start.date,j.finish.date]),[
  [4,2,'2026-12-04','2026-12-07'],[4,2,'2026-12-08','2026-12-09'],[1,1,'2026-12-08','2026-12-08']
 ]);
 assert.throws(()=>calculate({...input,start:'2026-02-31'}),/дату/);
});
test('A two-row Excel header preserves step labels and each day’s text, number or filled cell',()=>{
 const out=parseMatrix([['','Наименование работ','Дни месяца'],['','',1,2,3],['','Подбетонка','10ч',0,''],['','Изоляция','',20,'']],(r,c)=>r===3&&c===4);
 assert.deepEqual(out,{days:3,steps:[{name:'Подбетонка',values:['10ч','','']},{name:'Изоляция',values:['','20','●']}]});
 assert.throws(()=>parseMatrix([['Этап','Дата'],['Камера','2026-12-03']]),/Не найдена/);
});
