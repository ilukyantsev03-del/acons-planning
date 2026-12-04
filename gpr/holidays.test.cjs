const {test}=require('node:test');
const assert=require('node:assert/strict');
const {inPeriod}=require('./holidays');
test('Holiday reference clips ranges and includes verified transfers across the year boundary',()=>{
 const rows=inPeriod('2026-12-30','2027-01-03');
 assert.deepEqual(rows.map(x=>[x.from,x.to,x.name]),[
  ['2026-12-31','2026-12-31','Перенесённый выходной'],
  ['2027-01-01','2027-01-03','Новогодние каникулы']
 ]);
 assert(inPeriod('2027-02-20','2027-02-23').some(x=>x.from==='2027-02-22'));
 assert.equal(inPeriod('2028-01-01','2028-01-01').length,0);
});
