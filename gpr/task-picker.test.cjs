const {test}=require('node:test'),assert=require('node:assert/strict'),{parseHTML}=require('linkedom');global.GPR_REPORT=require('./report.js');const P=require('./task-picker');
const tasks=[{id:'b',parent:'g',order:20,num:20,name:'Монтаж дверей',preds:[]},{id:'g',parent:'root',order:1,name:'Номер TWIN',summary:true},{id:'root',parent:null,order:0,name:'График',summary:true},{id:'a',parent:'g',order:10,num:14,name:'Штукатурка стен',preds:[]},{id:'c',parent:'h',order:31,num:25,name:'Монтаж дверей',preds:[]},{id:'h',parent:'root',order:30,name:'Коридор',summary:true}];
test('Picker follows the graph hierarchy and matches print numbers',()=>{assert.deepEqual(P.catalog(tasks).rows.map(t=>t.id),['a','b','c']);assert.equal(P.catalog(tasks).numbers.get('a'),'14');assert.equal(P.catalog(tasks).numbers.get('g'),'');assert(P.catalog(tasks).rows[0].label.includes('Номер TWIN'));});
test('Search supports source number, name and group; excludes the current task',()=>{assert.equal(P.options(tasks,'a','b','№ 25').count,1);assert.equal(P.options(tasks,'a','b','дверей коридор').count,1);assert.equal(P.options(tasks,'a','b','штукатурка').count,0);assert.equal(P.options(tasks,'a','b','МОНТАЖ').count,2);});
test('Typing a search preserves the chosen predecessor and does not mark the form dirty',()=>{const {document}=parseHTML('<div id="host"><div data-pred="0"><input class="predSearch"><select class="predId">'+P.options(tasks,'a','b').html+'</select><small class="pred-search-count"></small></div></div>');const host=document.getElementById('host'),select=host.querySelector('select');let selected='b';Object.defineProperty(select,'value',{get:()=>selected,set:v=>selected=v,configurable:true});let dirty=0;P.bind(host,tasks,'a',()=>dirty++);const input=host.querySelector('input');input.value='неизвестная работа';input.oninput();assert.equal(select.value,'b');assert(select.innerHTML.includes('Текущая связь'));assert(host.textContent.includes('Найдено: 0'));assert.equal(dirty,0);input.value='25';input.oninput();assert.equal(select.value,'b');assert(select.innerHTML.includes('Коридор'));select.value='c';select.onchange();assert.equal(dirty,1);});
test('Labels are escaped as text',()=>{const bad=tasks.concat({id:'d',parent:'g',order:15,num:15,name:'<img onerror=bad()>',preds:[]});assert(P.options(bad,'b','a').html.includes('&lt;img'));assert(!P.options(bad,'b','a').html.includes('<img'));});

test('Missing existing predecessor is retained instead of silently selecting a different task',()=>{const result=P.options(tasks,'a','deleted-id','двери');const {document}=parseHTML('<select>'+result.html+'</select>');assert.equal(document.querySelector('option[selected]').getAttribute('value'),'deleted-id');assert(document.querySelector('option[selected]').textContent.includes('отсутствует'));});
test('Flat future schedules search by location and retain numbering with hidden tasks',()=>{const data=[{id:'a',num:10,name:'Монтаж',building:'ГК',block:2,floor:0,zone:'Захватка 7',order:2},{id:'b',num:20,name:'Монтаж',building:'ГК',block:1,floor:3,order:1}];assert.equal(P.options(data,'b',null,'захватка 7').count,1);assert.equal(P.options(data,'b',null,'этаж 0').count,1);const print=global.GPR_REPORT.dependencyRows([data[0]],data);assert.equal(print[0].reportNumber,P.catalog(data).numbers.get('a'));});
test('Facade predecessor catalog groups by stage and follows graph task order',()=>{const fs=require('node:fs'),vm=require('node:vm'),s=fs.readFileSync(__dirname+'/app.js','utf8'),code=s.slice(s.indexOf('function facadePickerRows(){'),s.indexOf('function renderDrawer(){'));const ctx={settings:{title:'Фасады'},stages:{s1:{id:'s1',short:'Этап 1',order:1},s2:{id:'s2',short:'Этап 2',order:2}},tasks:{b:{id:'b',num:20,name:'Двери',stage:'s2',order:2},a:{id:'a',num:10,name:'Монтаж',stage:'s1',order:1}},sortTasks:xs=>xs.sort((a,b)=>a.order-b.order),window:{GPR_TASK_PICKER:P}};vm.runInNewContext(code+';result=facadePickerRows();',ctx);assert.deepEqual(P.catalog(ctx.result).rows.map(t=>t.id),['a','b']);assert.equal(P.options(ctx.result,'a','b','этап 2').count,1);});

test('An exact prefixed work number comes before partial matches and the existing link',()=>{
 const rows=[{id:'p',num:1760,name:'Частичное совпадение'},{id:'exact',num:176,name:'Точное совпадение'},{id:'current',num:7,name:'Текущая связь'}];
 const {html,first}=P.options(rows,'other','current','№176');
 const {document}=parseHTML('<select>'+html+'</select>');
 assert.equal(first,'exact');
 assert.equal(document.querySelector('option').getAttribute('value'),'exact');
 assert.equal(document.querySelector('option[selected]').getAttribute('value'),'current');
});

test('Choosing a result collapses search, retains the selection and marks only real edits',()=>{
 const {document}=parseHTML('<div data-pred><input class="predSearch"><select class="predId">'+
  P.options(tasks,'a','b').html+'</select><input class="predLag"><small class="pred-search-count"></small></div>');
 const row=document.querySelector('[data-pred]'),search=row.querySelector('.predSearch'),select=row.querySelector('.predId');
 let selected='b',changes=0;
 Object.defineProperty(select,'value',{get:()=>selected,set:value=>{selected=value;}});
 Object.defineProperty(select,'size',{set:size=>select.setAttribute('size',size)});
 P.bind(row,tasks,'a',()=>changes++);
 search.value='25';
 search.oninput();
 assert(select.hasAttribute('size'));
 assert.equal(changes,0);
 search.onkeydown({key:'Enter',preventDefault(){}});
 assert.equal(select.value,'c');
 assert.equal(search.value,'');
 assert(!select.hasAttribute('size'));
 assert.equal(select.querySelector('option[selected]').textContent,'№ 25 · Монтаж дверей — Коридор');
 assert.equal(changes,1);
 row.querySelector('.predLag').oninput();
 assert.equal(changes,2);
});

test('Schedule search uses exact displayed numbers without changing the existing text fields',()=>{
 const rows=[{id:'a',num:934,name:'Лотки СС коридор'},{id:'b',num:1934,name:'Работа 934'},
  {id:'c',name:'Штукатурка стен'},{id:'d',summary:true,num:934,name:'Раздел'}];
 const numbers=()=>new Map([['a','934'],['b','1934'],['c','1'],['d','']]);
 const find=query=>rows.filter(P.workSearch(query,numbers,t=>[t.name])).map(t=>t.id);
 for(const query of ['934','№ 934','#934','№ 934'])assert.deepEqual(find(query),['a']);
 assert.deepEqual(find('1'),['c']);
 assert.deepEqual(find('ЛОТКИ'),['a']);
 assert.deepEqual(find('работа 934'),['b']);
 assert.deepEqual(find('999'),[]);
});

test('Semicolon-separated work numbers are exact in the graph and predecessor picker',()=>{
 const rows=[{id:'a',num:934,name:'Лотки'},{id:'b',num:1934,name:'Работа 934'},
  {id:'c',num:1021,name:'Монтаж'},{id:'d',num:10210,name:'Монтаж 1021'}];
 const {numbers}=P.catalog(rows);
 for(const query of ['934;1021',' № 934 ; #1021; 934; ','934;999;1021']){
  assert.deepEqual(rows.filter(P.workSearch(query,()=>numbers,t=>[t.name])).map(t=>t.id),['a','c']);
  assert.equal(P.options(rows,null,'b',query).count,2);
 }
 assert.equal(P.options(rows,'a',null,'934;1021').first,'c');
 assert.deepEqual(rows.filter(P.workSearch('Работа 934',()=>numbers,t=>[t.name])).map(t=>t.id),['b']);
});
