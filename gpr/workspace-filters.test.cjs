const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),{parseHTML}=require('linkedom');
const {document}=parseHTML(fs.readFileSync(__dirname+'/mockup.html','utf8')),window={};const c={window,document,console,Date,Intl,Map,Set,Array,String,Object,Number,MutationObserver:class{observe(){}},requestAnimationFrame:()=>1};vm.createContext(c);vm.runInContext(fs.readFileSync(__dirname+'/workspace-tools.js','utf8'),c);let renders=0;const W=window.GPR_WORKSPACE;W.mount(document.querySelector('.mock-top'),()=>renders++);
const tasks=[{id:'1',name:'Монтаж',building:'ГК',parent:'g1',contractor:'А'},{id:'2',name:'ПНР',building:'Ресторан',parent:'g2',contractor:'А'},{id:'3',name:'Монтаж',building:'Грязелечебница',parent:'g3',contractor:'Б'}];
const specs=[{key:'buildings',label:'Здания',items:['ГК','Ресторан','Грязелечебница'].map(v=>({value:v,label:v})),valueOf:t=>t.building},{key:'liftGroups',label:'Лифты',items:['g1','g2','g3'].map(v=>({value:v,label:v})),valueOf:t=>t.parent}];W.dimensionFilters(specs);W.options(tasks);
function toggle(key,value,checked=true){const d=document.querySelector(`[data-key="${key}"]`),el=[...d.querySelectorAll('.multi-options input')].find(el=>el.value===value);assert(el,value);el.checked=checked;d.querySelector('.multi-options').onchange({target:el});}
assert.equal(tasks.filter(W.accepts).length,3);toggle('buildings','ГК');toggle('buildings','Ресторан');assert.deepEqual(tasks.filter(W.accepts).map(t=>t.id),['1','2']);toggle('names','Монтаж');toggle('names','ПНР');assert.equal(tasks.filter(W.accepts).length,2);toggle('liftGroups','g1');assert.deepEqual(tasks.filter(W.accepts).map(t=>t.id),['1']);toggle('liftGroups','g2');assert.equal(tasks.filter(W.accepts).length,2);toggle('contractors','Б');assert.equal(tasks.filter(W.accepts).length,0);document.querySelector('[data-key="contractors"] [data-clear]').onclick();assert.equal(tasks.filter(W.accepts).length,2);assert.match(document.querySelector('[data-key="buildings"] summary').textContent,/2/);assert.match(W.title('График'),/ГК, Ресторан/);W.dimensionFilters(specs);assert.equal(tasks.filter(W.accepts).length,2);document.querySelector('[data-key="buildings"] [data-clear]').onclick();assert.equal(W.selection('buildings').length,0);assert(renders>=8);console.log('PASS: OR within dimensions, AND across dimensions, multi-work selection, reset, captions, title and selection preservation.');

const names=document.querySelector('[data-key="names"]');
const search=names.querySelector('input[type="search"]');
const displayed=()=>[...names.querySelectorAll('.multi-options input')].map(el=>el.value);
search.value='нов';
search.oninput({target:search});
const hidden={id:'4',name:'Скрытая работа',hidden:true,contractor:'Скрытый подрядчик'};
const renamed={...tasks[0],name:'Новый монтаж'};
W.options([renamed,tasks[2],hidden]);
assert.deepEqual(displayed(),['Монтаж','Новый монтаж']);
assert.deepEqual([...W.selection('names')],['Монтаж']);
assert.equal(names.querySelector('.multi-options label').hidden,true);
assert.equal(names.querySelectorAll('.multi-options label')[1].hidden,false);

W.options([renamed,hidden]);
assert.deepEqual(displayed(),['Новый монтаж']);
assert.equal(W.selection('names').length,0);
assert.match(names.querySelector('summary').textContent,/все$/);
assert.equal(names.querySelector('.multi-options label').hidden,false);

W.clearFilters();
const mockup=fs.readFileSync(__dirname+'/mockup.js','utf8');
const refresh=mockup.slice(mockup.indexOf('function refreshWorkOptions('),mockup.indexOf('function render(){'));
vm.runInContext('let shown=null; const W=window.GPR_WORKSPACE; const isFinishing=()=>false; const isLifts=()=>false; const isCombined=()=>false; const isParking=()=>false; const workScope=()=>()=>true; const $=id=>document.getElementById(id);\n'+refresh,c);
vm.runInContext('shown={tasks:[{name:"Работа из архива"}]};refreshWorkOptions();',c);
assert.deepEqual(displayed(),['Работа из архива']);
vm.runInContext('shown={tasks:[{name:"Работа текущего графика"}]};refreshWorkOptions();',c);
assert.deepEqual(displayed(),['Работа текущего графика']);
vm.runInContext('shown=null;refreshWorkOptions();',c);
assert.deepEqual(displayed(),[]);

const finishing=require('./finishing-ui');
const byOldType=[
 ['Устройство штукатурки',1],['Штукатурка стен',3],['Штукатурка стен ЛК этапа 2',3],
 ['Штукатурка стен этажа этапа 2',2],['Штукатурка стен этапа 1',9],['Штукатурка стен этапа 1 Тех помещ.',1]
];
const plaster=byOldType.flatMap(([type,count])=>Array.from({length:count},()=>({name:'Штукатурка стен',type})));
const distinct={name:'Штукатурка стен этапа 1',type:'Штукатурка стен этапа 1'};
const ceiling={name:'Потолок - штукатурка с окраской',type:'Потолок - штукатурка с окраской'};
const initial=[...plaster,distinct,ceiling];
const optionsFor=list=>finishing.dimensions({tasks:list}).filter(spec=>spec.key==='fin-type');
W.options(initial,{showNames:false});
W.dimensionFilters(optionsFor(initial));
assert.equal(names.hidden,true);
const workType=document.querySelector('[data-key="fin-type"]');
const optionValues=()=>[...workType.querySelectorAll('.multi-options input')].map(el=>el.value);
assert.deepEqual(optionValues(),['Потолок - штукатурка с окраской','Штукатурка стен','Штукатурка стен этапа 1']);
toggle('fin-type','Штукатурка стен');
assert.deepEqual(initial.filter(W.accepts),plaster);
const edited=plaster.map(task=>({...task,name:'Штукатурка стен обновлённая'}));
W.dimensionFilters(optionsFor([...edited,distinct,ceiling]));
assert(!optionValues().includes('Штукатурка стен'));
assert(optionValues().includes('Штукатурка стен обновлённая'));
assert.equal(W.selection('fin-type').length,0);
toggle('fin-type','Штукатурка стен обновлённая');
assert.deepEqual([...edited,distinct,ceiling].filter(W.accepts),edited);

W.clearFilters();
W.refreshFilters(tasks,{specs:[]});
const scopedSpecs=specs.map((spec,level)=>({...spec,level}));
const filterValues=key=>[...document.querySelectorAll(`[data-key="${key}"] .multi-options input`)].map(el=>el.value);
W.refreshFilters(tasks,{specs:scopedSpecs});
toggle('buildings','ГК');
W.refreshFilters(tasks,{specs:scopedSpecs});
assert.deepEqual(filterValues('liftGroups'),['g1']);
assert.deepEqual(filterValues('names'),['Монтаж']);
assert.deepEqual(filterValues('contractors'),['А']);
toggle('liftGroups','g1');
toggle('buildings','Ресторан');
toggle('buildings','ГК',false);
W.refreshFilters(tasks,{specs:scopedSpecs});
assert.deepEqual(filterValues('liftGroups'),['g2']);
assert.deepEqual([...W.selection('liftGroups')],[]);
assert.deepEqual(tasks.filter(W.accepts).map(t=>t.id),['2']);
assert.deepEqual(filterValues('names'),['ПНР']);
toggle('names','ПНР');
W.refreshFilters(tasks,{specs:scopedSpecs,visible:()=>false});
assert.deepEqual([...W.selection('names')],['ПНР']);
assert.deepEqual(filterValues('contractors'),[]);
