const {test}=require('node:test'),assert=require('node:assert/strict'),R=require('./report');require('./cuts');const C=global.GPR_CUTS;
const rows=[{id:'top',name:'Кровля',summary:true},{id:'b',parent:'top',name:'Ресторан',summary:true},{id:'z',parent:'b',name:'отм. 14.200',summary:true},{id:'a',parent:'z',name:'Гидроизоляция',num:179},{id:'c',parent:'z',name:'Примыкания',num:180},{id:'empty',parent:'top',name:'Другая зона',summary:true},{id:'d',parent:'empty',name:'Примыкания',num:200}];
test('Compact snapshot uses at most two header levels while preserving every task and number',()=>{const before=JSON.stringify(rows),out=C.compactStructure(rows),by=new Map(out.map(t=>[t.id,t]));assert(out.some(t=>t.name==='Ресторан · отм. 14.200'));for(const t of out.filter(t=>!t.summary)){let depth=0;for(let p=by.get(t.parent);p;p=by.get(p.parent))depth++;assert(depth<=2);}assert.deepEqual(out.filter(t=>!t.summary).map(t=>t.num),[179,180,200]);assert.equal(JSON.stringify(rows),before);});
test('Print exclusions remove only selected IDs and empty headings, preserving same-named works elsewhere',()=>{const source=C.compactStructure(rows),before=JSON.stringify(source),out=C.printableRows(source,new Set(['c','d']));assert.deepEqual(out.filter(t=>!t.summary).map(t=>t.id),['a']);assert(!out.some(t=>t.name==='Другая зона'));assert.equal(JSON.stringify(source),before);assert.equal(C.printableRows(source,new Set).filter(t=>!t.summary).length,3);assert.equal(C.printableRows(source,new Set(['a','c','d'])).length,0);});
test('Settings persist independently for every existing or future graph',()=>{const mem=new Map;global.localStorage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v)};const make=id=>({o:{id:()=>id}}),one=make('parking-main');C.Controller.prototype.restoreColumns.call(one);one.excludedPrint.add('c');one.printColumns={comment:true};one.printSettings.successors=true;C.Controller.prototype.saveColumns.call(one);const restored=make('parking-main');C.Controller.prototype.restoreColumns.call(restored);assert(restored.excludedPrint.has('c'));assert.equal(restored.printColumns.comment,true);assert.equal(restored.printSettings.successors,true);const other=make('new-future-graph');C.Controller.prototype.restoreColumns.call(other);assert.equal(other.excludedPrint.size,0);assert.equal(other.columns.section,false);assert.equal(other.columns.comment,false);delete global.localStorage;});
test('Paired dates and optional columns work on every profile, not just combined graph',()=>{for(const profile of ['parking-main','finishing-main','lifts-main','facade-main','future']){const o={profile,compactDates:true,cutColumns:{...C.SCREEN_COLUMNS,progress:true,comment:false},firstDate:'2026-11-24',secondDate:'2026-11-30'},cols=C.cutColumns(o);assert(cols.some(c=>c.key==='currentDates'));assert(cols.some(c=>c.key==='baseDates'));assert(cols.some(c=>c.key==='progress'));assert(!cols.some(c=>c.key==='section'||c.key==='comment'));}});

test('Parking cuts group the selected work by section and the saved zone',()=>{
 const source=[
  {id:'parking-section-1',name:'Сваи',summary:true},
  {id:'piles',name:'Захв. 1.1',parent:'parking-section-1',summary:true},
  {id:'110',name:'Устройство БНС',parent:'piles',zone:'Захв. 1.1'},
  {id:'parking-section-2',name:'Земляные работы и анкеры',summary:true},
  {id:'earth-a',name:'6',parent:'parking-section-2',summary:true},
  {id:'120',name:'Доработка грунта',parent:'earth-a',zone:'2',was:8},
  {id:'earth-b',name:'Захв. 4.1',parent:'parking-section-2',summary:true},
  {id:'129',name:'Доработка грунта',parent:'earth-b',zone:'Захв. 4.1'},
  {id:'150',name:'Устройство анкеров',parent:'earth-a',zone:'2'},
  {id:'parking-section-3',name:'Монолит',summary:true},
  {id:'monolith',name:'Захватка 3.2',parent:'parking-section-3',summary:true},
  {id:'11',name:'Устройство бетонной подготовки',parent:'monolith'}
 ];
 const snapshot=JSON.stringify(source),rows=C.parkingStructure(source);
 assert.deepEqual(rows.map(t=>t.summary?t.name:t.id),['Сваи','Захватка 1.1','110','Земляные работы и анкеры','Захватка 2','120','150','Захватка 4.1','129','Монолит','Захватка 3.2','11']);
 const printed=C.printableRows(rows,new Set(['110','120','129','11']));
 assert.deepEqual(printed.map(t=>t.summary?t.name:t.id),['Земляные работы и анкеры','Захватка 2','150']);
 assert.equal(rows.find(t=>t.id==='120').was,8);
 assert.equal(JSON.stringify(source),snapshot);
});

test('Period print starts with every filtered work across schedule profiles',()=>{
 for(const profile of ['facade-main','parking-main','finishing-main','lifts-main','combined-main','mockup-block2','future']){
  let period='';
  const c=Object.create(C.Controller.prototype);
  c.o={id:()=>profile,printPeriod:()=>period};
  c.excludedPrint=new Set(['a','c','d']);
  assert.equal(C.printableRows(rows,c.printExclusions()).length,0);
  period='2026-12-01/2026-12-10';
  assert.deepEqual(C.printableRows(rows,c.printExclusions()).filter(t=>!t.summary).map(t=>t.id),['a','c','d']);
  c.printExclusions().add('a');
  assert.deepEqual(C.printableRows(rows,c.printExclusions()).filter(t=>!t.summary).map(t=>t.id),['c','d']);
  period='2026-12-02/2026-12-10';
  assert.equal(c.printExclusions().size,0);
  period='';
  assert.equal(c.printExclusions().size,3);
  period='2026-12-01/2026-12-10';
  assert.equal(c.printExclusions().size,0);
 }
});
