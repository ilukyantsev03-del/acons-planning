require('./report');
const {test}=require('node:test'),assert=require('node:assert/strict'),{parseHTML}=require('linkedom'),P=require('./parking-volumes');
const fixtures=[{id:'f',section:'Монолит',name:'Устройство ФП',vol:100,start:'2026-11-27',finish:'2026-12-03',zone:'Захватка 1',percent:0,progressMode:'percent',facts:{}},{id:'a',section:'Земляные работы и анкеры',name:'Устройство анкеров',vol:8,start:'2026-11-25',finish:'2026-11-29',zone:'Захватка 4.1',percent:0,progressMode:'percent',facts:{}},{id:'p',section:'Сваи',name:'Устройство БНС',vol:null,start:'2026-11-27',finish:'2026-12-04',zone:'Захватка 1',percent:0,progressMode:'percent',facts:{}}];
test('Parking analysis renders summaries, monthly volumes, people and the incomplete pile coverage',()=>{const {document}=parseHTML('<html><head></head><body><main id="host"></main><div id="printRoot"></div></body></html>');global.document=document;P.state.panel='summary';const host=document.getElementById('host'),ctx={tasks:fixtures,asOf:'2026-11-27',canEdit:false};P.render(host,ctx);assert.equal(host.querySelectorAll('.pa-months').length,2);assert(host.textContent.includes('Конструктив выше ФП'));assert(host.textContent.includes('Сваи: объём 0 / 1'));assert(host.textContent.includes('Не заполнен объём: 1'));P.print(ctx);assert.equal(document.querySelectorAll('.parking-report').length,1);assert.equal(document.querySelectorAll('.parking-report .pa-months').length,2);});
test('Daily plan is separate from fact; changing day facts uses the existing save handler',async()=>{const {document}=parseHTML('<main id="host"></main>');const host=document.getElementById('host');P.state.panel='daily';P.state.kind='anchors';P.state.day='2026-11-27';P.state.span=14;P.state.remaining=false;let saved;P.render(host,{tasks:fixtures,asOf:'2026-11-27',canEdit:true,saveFact:async(...args)=>{saved=args;}});assert(host.textContent.includes('План к 27.11.26'));const input=host.querySelector('[data-pa-fact-task="a"][data-pa-fact-day="2026-11-27"]');assert(input);assert.equal(input.value,'');input.value='2';await input.onchange();assert.deepEqual(saved,['a','2026-11-27','2']);assert.deepEqual(fixtures[1].facts,{});});

test('Parking can select multiple work types and print one labeled section per type',()=>{
 const {document}=parseHTML('<html><head></head><body><main></main><div id="printRoot"></div></body></html>');
 global.document=document;
 const host=document.querySelector('main'),ctx={tasks:fixtures,asOf:'2026-11-27',canEdit:false};
 P.state.panel='daily';P.state.kind='anchors';P.state.kinds=undefined;P.state.day='2026-11-27';P.state.span=14;
 P.render(host,ctx);
 const picker=host.querySelector('.pa-kind-picker');
 picker.open=true;
 picker.querySelector('[data-pa-kind=anchors]').checked=true;
 picker.querySelector('[data-pa-kind=concrete]').checked=true;
 picker.onchange();
 assert.equal(host.querySelectorAll('.pa-kind-heading').length,2);
 assert.equal(picker.open,true);
 P.print(ctx);
 const sheets=[...document.querySelectorAll('.parking-report')];
 assert.equal(sheets.length,2);
 assert.match(sheets[0].querySelector('.pa-kind-heading').textContent,/Бетон/);
 assert.match(sheets[1].querySelector('.pa-kind-heading').textContent,/Устройство анкеров/);
 assert(!sheets.some(s=>s.querySelector('.pa-kind-heading').textContent.includes('Сваи')));
 delete P.state.kinds;
});

test('Daily planning offers longer ranges and prints all 45 days, including the final partial sheet',()=>{
 const {document}=parseHTML('<html><head></head><body><main></main><div id="printRoot"></div></body></html>');
 global.document=document;
 const host=document.querySelector('main'),ctx={tasks:fixtures,asOf:'2026-11-27',canEdit:false};
 Object.assign(P.state,{panel:'daily',kind:'anchors',kinds:undefined,day:'2026-11-27',span:28});
 P.render(host,ctx);
 const period=host.querySelector('#paSpan');
 assert.deepEqual([...period.querySelectorAll('option')].map(e=>Number(e.value)),[1,14,28,35,40,45]);
 period.onchange({target:{value:'45'}});
 assert.equal(P.dailyData(fixtures,ctx).days.length,45);
 assert.match(host.querySelector('.pa-kind-heading').textContent,/27\.11\.26 — 10\.01\.27/);
 P.print(ctx);
 const sheets=[...document.querySelectorAll('.parking-report')];
 assert.equal(sheets.length,4);
 assert.match(sheets.at(-1).querySelector('.pa-kind-heading').textContent,/08\.01\.27 — 10\.01\.27/);
});

test('Daily fact keeps its scroll position when the same period is rendered after saving',async()=>{
 const {document}=parseHTML('<main></main>');
 const host=document.querySelector('main');
 const task={...fixtures[1],finish:'2027-01-10',facts:{}};
 Object.assign(P.state,{panel:'daily',kind:'anchors',kinds:undefined,day:'2026-11-27',span:45,remaining:false});
 const ctx={tasks:[task],asOf:'2026-11-27',canEdit:true,saveFact:async(id,day,value)=>{
  task.facts[day]=Number(value);
  P.render(host,ctx);
 }};
 P.render(host,ctx);
 const scroller=()=>host.querySelector('.pa-daily-scroll');
 const input=()=>host.querySelector('[data-pa-fact-day="2027-01-10"]');
 assert.equal(scroller().style.getPropertyValue('--pa-day-count'),'45');
 assert.equal(scroller().querySelectorAll('thead th').length,49);
 scroller().scrollLeft=1500;
 scroller().scrollTop=160;
 host.scrollTop=70;
 input().value='2';
 await input().onchange();
 assert.equal(input().value,'2');
 assert.equal(scroller().scrollLeft,1500);
 assert.equal(scroller().scrollTop,160);
 assert.equal(host.scrollTop,70);
 host.querySelector('#paDay').onchange({target:{value:'2026-11-28'}});
 assert.notEqual(scroller().scrollLeft,1500);
});

test('One-day parking view shows the day plan and saved zeroes, with access to unscheduled rows',()=>{
 const {document}=parseHTML('<main></main>');
 const host=document.querySelector('main');
 const task=fixtures[1],day='2026-11-24';
 const reported={...task,id:'recorded',facts:{[day]:0}};
 const poured={...fixtures[0],id:'poured',finish:'2026-11-27'};
 const ctx={tasks:[task,reported,poured],asOf:'2026-11-27',canEdit:true};
 Object.assign(P.state,{panel:'daily',kind:'all',kinds:undefined,day:'2026-11-27',span:40,singleDay:day,singleDayFilter:true});
 P.render(host,ctx);
 const period=host.querySelector('.pa-daily-scroll');
 period.scrollLeft=450;
 host.querySelector('#paSpan').onchange({target:{value:'1'}});
 assert.equal(host.querySelector('#paDay').getAttribute('value'),day);
 assert.equal(host.querySelector('[data-pa-fact-task="recorded"]').value,'0');
 assert.equal(host.querySelector('[data-pa-fact-task="a"]'),null);
 host.querySelector('#paDayFilter').onchange({target:{checked:false}});
 assert(host.querySelector('[data-pa-fact-task="a"]'));
 host.querySelector('#paDay').onchange({target:{value:'2026-11-27'}});
 host.querySelector('#paDayFilter').onchange({target:{checked:true}});
 assert(host.querySelector('[data-pa-fact-task="poured"]'));
 host.querySelector('#paSpan').onchange({target:{value:'40'}});
 assert.equal(host.querySelector('#paDay').getAttribute('value'),'2026-11-27');
 assert.equal(host.querySelector('.pa-daily-scroll').scrollLeft,450);
});

test('Printed dates are separate and optional quantity columns use recorded facts',()=>{
 const {document}=parseHTML('<html><head></head><body><main></main><div id="printRoot"></div></body></html>');
 global.document=document;
 const planned={...fixtures[1],percent:75};
 const reported={...planned,id:'recorded',name:'Устройство анкеров, факт',facts:{'2026-11-27':3}};
 const ctx={tasks:[planned,reported],asOf:'2026-11-27',canEdit:false};
 Object.assign(P.state,{panel:'daily',kind:'anchors',kinds:undefined,day:'2026-11-27',span:14});
 P.print(ctx,{paper:'A3',orientation:'landscape',days:14,columns:{total:true,completed:true,readiness:true}});
 const root=document.getElementById('printRoot'),head=root.querySelector('thead');
 assert.deepEqual([...head.querySelectorAll('th')].slice(0,6).map(x=>x.textContent.trim()),['Работа / захватка','Начало','Окончание','Всего','Выполнено','Готовность, %']);
 const rows=[...root.querySelectorAll('tbody tr')];
 assert.equal(rows[0].querySelector('.pa-print-completed').textContent,'—');
 assert.match(rows[1].querySelector('.pa-print-completed').textContent,/^3\s+шт\./);
 assert.equal(rows[0].querySelector('.pa-print-readiness').textContent,'75%');
 assert.doesNotMatch(root.textContent,/по готовности/);
 P.print(ctx,{paper:'A4',orientation:'portrait',days:7,columns:{total:false,completed:false,readiness:false}});
 assert.equal(root.querySelectorAll('.pa-print-total,.pa-print-completed,.pa-print-readiness').length,0);
 assert.equal(root.querySelectorAll('thead .pa-print-date').length,4);
});

test('One sheet includes the full period and all selected work types in a single table',()=>{
 const {document}=parseHTML('<html><head></head><body><main></main><div id="printRoot"></div></body></html>');
 global.document=document;
 Object.assign(P.state,{panel:'daily',kind:'all',kinds:undefined,day:'2026-11-27',span:45});
 P.print({tasks:fixtures,asOf:'2026-11-27',canEdit:false},{
  paper:'A3',orientation:'landscape',mode:'single',scale:120,columns:{total:true,completed:true,readiness:true}
 });
 const sheets=document.querySelectorAll('.parking-report');
 assert.equal(sheets.length,1);
 assert.equal(sheets[0].querySelectorAll('table').length,1);
 assert.equal(sheets[0].querySelectorAll('colgroup col').length,53);
 const calendar=[...sheets[0].querySelectorAll('.pa-calendar-month')];
 assert.deepEqual(calendar.map(el=>el.textContent.trim()),['Ноябрь 2026','Декабрь 2026','Январь 2027']);
 assert.deepEqual(calendar.map(el=>el.getAttribute('colspan')),['4','31','10']);
 assert.equal(sheets[0].querySelectorAll('.pa-calendar-day').length,45);
 assert.equal(sheets[0].querySelectorAll('.pa-calendar-day.pa-sunday').length,7);
 assert.equal(sheets[0].querySelector('.pa-calendar-day.pa-month-start').textContent.trim(),'01');
 assert.match(sheets[0].querySelector('td.pa-print-total').textContent,/^100\s+м³$/);
 assert.deepEqual([...sheets[0].querySelectorAll('.pa-print-group th')].map(el=>el.textContent.trim()),['Бетон','Устройство анкеров','Сваи']);
 assert.equal(sheets[0].querySelector('.pa-print-group th').getAttribute('colspan'),'53');
 assert.match(sheets[0].textContent,/27\.11\.26 — 10\.01\.27/);
 assert.equal(document.getElementById('paPreviewScale').value,'120');
});

test('Printed comparison uses plan and recorded fact at the same date and can be toggled',()=>{
 const {document}=parseHTML('<html><head></head><body><div id="printRoot"></div></body></html>');
 global.document=document;
 const planned={...fixtures[1],percent:75};
 const rows=[
  planned,
  {...planned,id:'behind',facts:{'2026-11-27':3,'2026-11-28':5}},
  {...planned,id:'ahead',facts:{'2026-11-27':7}},
  {...planned,id:'zero',facts:{'2026-11-27':0}}
 ];
 const ctx={tasks:rows,asOf:'2026-11-27',canEdit:false};
 Object.assign(P.state,{panel:'daily',kind:'anchors',kinds:undefined,day:'2026-11-27',span:14,remaining:false});
 const settings={mode:'single',columns:{plan:true,completed:true,difference:true}};
 P.print(ctx,settings);
 const root=document.getElementById('printRoot');
 assert.equal(root.querySelector('thead .pa-print-plan').textContent,'План к 27.11.26');
 assert.deepEqual([...root.querySelectorAll('td.pa-print-difference')].map(el=>el.textContent),['—','-3','+1','-6']);
 P.print(ctx,{...settings,columns:{plan:false,completed:false,difference:true}});
 assert.equal(root.querySelectorAll('.pa-print-plan,.pa-print-completed').length,0);
 assert.equal(root.querySelectorAll('td.pa-print-difference').length,4);
 P.print(ctx,{...settings,columns:{difference:false}});
 assert.equal(root.querySelectorAll('.pa-print-difference').length,0);
});
