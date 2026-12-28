const {test}=require('node:test'),assert=require('node:assert/strict'),R=require('./report');require('./cuts');const C=global.GPR_CUTS;
const work=(id,direction,building='Главный корпус',extra={})=>({id,num:id,name:'Работа '+id,direction,building,start:'2026-11-01',finish:'2026-12-15',baseStart:'2026-11-01',baseFinish:'2026-12-10',progress:'0%',...extra});
const rows=[work('10','Кровля','Главный корпус',{block:'1'}),work('20','Кладка','Главный корпус',{block:'4'}),work('30','Инж.здания','РЧВ',{reservoir:'Верхний резервуар'}),work('40','Инж.здания','РЧВ',{reservoir:'Нижний резервуар'})];
const opts={profile:'combined-main',combinedPrint:true,combinedSplit:true,title:'Общий график',compactWorkNames:true,start:'2026-11-01',end:'2026-12-31',paper:'A3',layout:'readable',ganttWidth:52,firstDate:'2026-11-24',secondDate:'2026-11-30',cutColumns:{section:false,comment:false},deviationConvention:'plan-minus-finish'};
test('Combined graph and snapshot separate engineering, keep roofing and masonry together, retain every ID and number',()=>{for(const mode of ['gantt','dynamics']){const source=mode==='dynamics'?rows.map(t=>({...t,after:t,base:{start:t.baseStart,finish:t.baseFinish},now:-5,was:-9})):rows;const before=JSON.stringify(source),ps=R.plan(source,opts.start,opts.end,'A3',61,mode,0,{...opts,mode});assert.equal(ps.length,2);assert.deepEqual(ps[0].rows.filter(t=>!t.summary).map(t=>t.id),['10','20']);assert.deepEqual(ps[1].rows.filter(t=>!t.summary).map(t=>t.id),['30','40']);assert.equal(ps[0].combinedTitle,'Кровля и оставшаяся кладка');assert.equal(ps[1].combinedTitle,'Инж.здания');const h=R.html(ps,{...opts,mode,dependencyRows:rows});assert(h.includes('Лист 2 из 2'));assert(h.includes('Верхний резервуар'));assert(h.includes('Нижний резервуар'));assert(h.includes('report-level-0'));assert(h.includes('report-level-1'));assert.equal(JSON.stringify(source),before);if(mode==='dynamics'){assert(h.includes('Текущие сроки'));assert(h.includes('Базовые сроки'));assert(h.includes('Отклонение на 24.11.26'));assert(!h.includes('>Текущее начало<'));}}});
test('Unchecked split allows one sheet and filtered single direction creates no empty engineering page',()=>{const ps=R.plan(rows,opts.start,opts.end,'A3',61,'gantt',0,{...opts,combinedSplit:false});assert.equal(ps.length,1);const roofing=R.plan(rows.slice(0,1),opts.start,opts.end,'A3',61,'gantt',0,opts);assert.equal(roofing.length,1);assert.equal(roofing[0].combinedTitle,'Кровля');});
test('Grouping removes old deep headers, preserves reservoir and keeps part as context',()=>{const source=[{id:'old-root',summary:true,name:'Старый раздел'},...rows.map(t=>({...t,parent:'old-root',part:'Левая половина'}))],out=R.combinedRows(source);assert(!out.some(t=>t.id==='old-root'));assert(out.filter(t=>!t.summary).every(t=>t.context==='Левая половина'));assert.equal(out.filter(t=>!t.summary).length,4);});
test('Monthly strips, long comments and measured repagination retain engineering boundary and all works once per period',()=>{const src=Array.from({length:70},(_,i)=>work(String(i),i<20?'Кровля':i<30?'Кладка':'Инж.здания','РЧВ',{reservoir:i<50?'Верхний резервуар':'Нижний резервуар'}));for(const mode of ['gantt','dynamics']){const ps=R.plan(src,opts.start,opts.end,'A3',mode==='gantt'?28:61,mode,0,{...opts,mode,mockupBodyBudgetMM:60,cutBodyBudgetMM:60});assert(ps.length>2);for(const start of new Set(ps.map(p=>p.start))){const works=ps.filter(p=>p.start===start).flatMap(p=>p.rows.filter(t=>!t.summary));assert.equal(new Set(works.map(t=>t.id)).size,70);assert.equal(works.length,70);}assert(ps.every(p=>!(p.rows.some(t=>t.direction==='Инж.здания')&&p.rows.some(t=>t.direction!=='Инж.здания'))));}});
test('Pair dates are optional; choosing only finish keeps finish column and imported deviations remain days',()=>{const columns=C.cutColumns({...opts,cutColumns:{...opts.cutColumns,start:false,baseStart:false}});assert(columns.some(c=>c.key==='finish'));assert(!columns.some(c=>c.key==='currentDates'));const cell=C.cutCell({...rows[0],after:rows[0],now:-10,was:-12,deviationConvention:'plan-minus-finish'},'was',opts);assert(cell.includes('-12 дн.'));assert(cell.includes('bad'));});
test('Readiness belongs to report batch, not to arbitrary page or entire combined graph',()=>{const o={...opts,combinedMetricRows:[{...rows[0],progress:'100%'},{...rows[2],progress:'0%'}]};assert.equal(R.combinedPageOptions({combinedSplit:true,combinedEngineering:false,combinedTitle:'Кровля'},o).metrics.progress,100);assert.equal(R.combinedPageOptions({combinedSplit:true,combinedEngineering:true,combinedTitle:'Инж.здания'},o).metrics.progress,0);});
test('Printed reservoir details move into the comment column and preserve existing comments',()=>{
 const source={
  ...rows[2],name:'Устройство монолитных подпорных стен',
  part:'Ростверк',comment:'Уточнить срок',status:'in_progress'
 };
 const options={...opts,mode:'dynamics',cutColumns:{section:false,comment:true}};
 const pages=R.plan([source],options.start,options.end,'A3',61,'dynamics',0,options);
 const html=R.html(pages,options);
 assert.match(html,/>Работа<.*>Комментарий<.*>Статус</);
 assert.match(html,/<b>Устройство монолитных подпорных стен<\/b><\/td><td[^>]+comment">Ростверк · Уточнить срок<\/td>/);
 assert.match(html,/РЧВ · Верхний резервуар/);
 assert.match(html,/>В работе<\/span>/);
 const withoutComment=R.html(pages,{...options,cutColumns:{section:false,comment:false}});
 assert.doesNotMatch(withoutComment,/>Комментарий</);
 assert.match(withoutComment,/<small>Ростверк<\/small>/);
});

test('Reservoir-only sheets label the area column and repeat groups after both reservoir breaks',()=>{
 const areas=['левая половина','правая половина','ПС-1','Ростверк','ПС-2',''];
 const source=['Верхний резервуар','Нижний резервуар'].flatMap((reservoir,group)=>
  areas.map((part,index)=>work('rchv-'+group+'-'+index,'Инж.здания','РЧВ',
   {name:'Работа '+index,reservoir,part,comment:index===1?'Комментарий по сроку':''})));
 const options={...opts,mode:'dynamics',cutBodyBudgetMM:39,cutColumns:{section:true,comment:true}};
 const pages=R.plan(source,options.start,options.end,'A4',61,'dynamics',0,options);
 for(const reservoir of ['Верхний резервуар','Нижний резервуар']){
  assert(pages.some(p=>p.rows.some(t=>t.name==='РЧВ · '+reservoir&&t.continued)));
 }
 assert.deepEqual(pages.flatMap(p=>p.rows.filter(t=>!t.summary).map(t=>t.id)),source.map(t=>t.id));
 const html=R.html(pages,options);
 assert.equal((html.match(/>Участок</g)||[]).length,pages.length);
 assert.match(html,/РЧВ · Верхний резервуар · продолжение/);
 assert.match(html,/РЧВ · Нижний резервуар · продолжение/);
 assert.match(html,/data-cut-column="section"[^>]*>Левая половина<\/td><td[^>]+name"><b>Работа 0<\/b><\/td>/);
 assert.match(html,/data-cut-column="section"[^>]*>—<\/td>/);
 assert.match(html,/>Комментарий по сроку<\/td>/);
 assert.doesNotMatch(html,/Правая половина · Комментарий по сроку|<small>правая половина<\/small>/);
});
test('Mixed snapshot preserves building section and work context outside reservoirs',()=>{
 const reservoir=work('rv','Инж.здания','РЧВ',{reservoir:'Нижний резервуар',part:'ПС-1'});
 const diesel=work('des','Инж.здания','ДЭС',{part:'ЭС',comment:'Комментарий ДЭС'});
 const options={...opts,mode:'dynamics',cutColumns:{section:true,comment:true}};
 const pages=R.plan([reservoir,diesel],options.start,options.end,'A3',61,'dynamics',0,options);
 assert.equal(pages.length,1);
 const html=R.html(pages,options);
 assert.match(html,/>Раздел \/ захватка</);
 assert.match(html,/data-cut-column="section"[^>]*>ПС-1<\/td>/);
 assert.match(html,/data-cut-column="section"[^>]*>ДЭС<\/td><td[^>]+name"><b>Работа des<\/b><small>ЭС<\/small><\/td><td[^>]+comment">Комментарий ДЭС<\/td>/);
});
