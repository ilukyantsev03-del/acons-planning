'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('./schedule-tools');

test('An export can be pasted back with group levels, working dates and optional comments',()=>{
 const rows=[
  {name:'Поставка',depth:0,percent:93,days:217,start:'2026-05-18',finish:'2026-12-21'},
  {name:'Инсталляции',depth:1,percent:100,days:0,start:'2026-05-18',finish:'2026-05-18',note:'Согласовано'}
 ];
 const copied=S.copyCells(rows,true);
 assert.match(copied,/Наименование работ\tГотовность\tДлительность\tДней\tНачало\tОкончание\tКомментарий/);
 assert.match(copied,/Инсталляции\t100%\t0 дн\.\t0,00\t18\.05\.2026\t18\.05\.2026/);
 assert.deepEqual(S.parseRows(S.readDelimited(copied)),rows.map(({name,depth,percent,start,finish,note})=>({name,level:depth,start,finish,percent,note:note??''})));
});

test('Import rejects reversed and invalid dates, retaining row numbers',()=>{
 assert.throws(()=>S.parseRows(S.readDelimited('Работа;Начало;Окончание\nУстройство;18.05.26;17.05.26')),/Строка 2.*сроки|Строка 2.*даты/);
 assert.throws(()=>S.parseRows(S.readDelimited('Работа;Начало;Окончание\nУстройство;31.02.26;03.03.26')),/Строка 2.*31.02.26/);
 assert.throws(()=>S.parseRows(S.readDelimited('Работа;Уровень\nУстройство;2')),/Строка 2.*Уровни/);
});

test('The full tree includes top-level sections and preserves child order',()=>{
 const tasks=[
  {id:'root',parent:null,summary:true,name:'График'},
  {id:'a',parent:'root',summary:true,name:'Поставка',order:1},
  {id:'b',parent:'a',name:'Инсталляции',order:2},
  {id:'c',parent:'a',name:'Встраиваемые элементы',order:1}
 ];
 assert.deepEqual(S.treeExport(tasks,t=>({name:t.name})),[
  {name:'Поставка',depth:0,group:true},
  {name:'Встраиваемые элементы',depth:1,group:false},
  {name:'Инсталляции',depth:1,group:false}
 ]);
});
