const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('./cuts');require('./report');
const row={id:'a',name:'Работа',before:undefined,after:{start:'2026-11-01',finish:'2026-12-10',percent:0},base:{finish:'2026-12-01'},was:null,now:9,added:true},obs={day:'2026-11-24',column:'AI',values:{a:{value:-5,baselineFinish:'2026-12-01'}}};
test('Imported historical deviation is literal and does not fabricate a historical state',()=>{const [t]=C.applyFinishObservation([row],obs,'plan-minus-finish');assert.equal(t.was,-5);assert.equal(t.now,-9);assert.equal(t.change,4);assert.equal(t.before,undefined);assert.equal(t.added,false);assert.equal(t.finishObservation.day,'2026-11-24');assert(C.cutCell(t,'finishA').includes('—'));assert.equal(C.deviationClass(t,'was'),'bad');assert.equal(C.deviationClass(t,'now'),'bad');});
test('Historical zero is retained; missing values and changed baselines stay unknown',()=>{assert.equal(C.applyFinishObservation([row],{...obs,values:{a:{value:0,baselineFinish:'2026-12-01'}}},'plan-minus-finish')[0].was,0);assert.equal(C.applyFinishObservation([row],{...obs,values:{}},'plan-minus-finish')[0].was,null);assert.equal(C.applyFinishObservation([{...row,base:{finish:'2026-12-02'}}],obs,'plan-minus-finish')[0].was,null);});
test('Partial imported observation bypasses history RPC but never claims a saved full state',async()=>{const c=Object.create(C.Controller.prototype);Object.assign(c,{finishObservations:obs,historyStart:'2026-11-30',o:{id:()=> 'test'},cache:new Map});const result=await c.state('2026-11-24');assert.equal(result.available,false);assert.equal(result.observationOnly,true);assert.equal(result.state,undefined);assert.equal(result.finishObservation.values.a.value,-5);assert.equal((await c.state('2026-11-25')).available,false);});
test('Other schedules retain the existing sign and full-state comparison',()=>{const t=C.applyFinishObservation([{...row,was:4}],undefined)[0];assert.equal(t.now,9);assert.equal(t.was,4);assert.equal(t.change,5);assert.equal(C.deviationClass(t,'now'),'bad');});
test('Screen and print headings distinguish current deviation from the imported date',()=>{const cols=C.cutColumns({deviationConvention:'plan-minus-finish',firstDate:'2026-11-24',secondDate:'2026-11-30'});assert.equal(cols.find(c=>c.key==='now').label,'Отклонение окончания');assert.equal(cols.find(c=>c.key==='was').label,'Отклонение на 24.11.26');const [t]=C.applyFinishObservation([row],obs,'plan-minus-finish'),html=C.reportHtml([{rows:[t]}],{paper:'A3',firstDate:'2026-11-24',secondDate:'2026-11-30',deviationConvention:'plan-minus-finish',finishObservationDay:'2026-11-24'});assert(html.includes('Отклонение окончания'));assert(html.includes('Отклонение на 24.11.26'));assert(html.includes('-5 дн.'));assert(html.includes('без исторических дат'));});

test('A dated deviation correction preserves the Excel value and applies only to its baseline',()=>{
 const correction={taskId:'a',day:obs.day,baselineId:'baseline-source',baselineFinish:'2026-12-01',deviation:0,reason:'Проверено по исходнику'};
 const apply=(edits,base='baseline-source')=>C.applyFinishObservation([row],obs,'plan-minus-finish',edits,base)[0];
 const adjusted=apply([correction]);
 assert.equal(adjusted.was,0);
 assert.equal(adjusted.now,-9);
 assert.equal(adjusted.change,9);
 assert.equal(adjusted.finishObservation.original,-5);
 assert.match(C.cutCell(adjusted,'was',{showCorrectionNotes:true}),/Проверено по исходнику/);
 assert.equal(apply([correction],'other').was,-5);
 assert.equal(apply([correction,{...correction,revoked:true}]).was,-5);
 assert.equal(obs.values.a.value,-5);
 assert.equal(C.applyFinishObservation([{...row,base:{finish:'2026-12-02'}}],obs,'plan-minus-finish',[correction],'baseline-source')[0].was,null);
});

test('Baseline date edits preserve unrelated rows, links and historic observations',()=>{
 const task={id:'a',start:'2026-12-12',finish:'2026-12-15',preds:[]};
 const saved={id:'a',start:'2026-11-21',finish:'2026-12-01',preds:[{id:'old'}]},other={id:'b'};
 const archived={state:{tasks:[saved,other]},finishObservations:obs};
 const next=C.updateBaselineDates(archived,task,'2026-11-22','2026-12-03');
 assert.equal(next.state.tasks[0].finish,'2026-12-03');
 assert.deepEqual(next.state.tasks[0].preds,saved.preds);
 assert.equal(next.state.tasks[1],other);
 assert.equal(next.finishObservations,obs);
 assert.equal(task.finish,'2026-12-15');
 assert.equal(next.taskBaselineUpdates[0].before,saved);
 const facade={items:{a:['2026-11-21','2026-12-01']},links:{a:[{id:'old'}]}};
 const flat=C.updateBaselineDates(facade,task,'2026-11-22','2026-12-03');
 assert.deepEqual(flat.items.a,['2026-11-22','2026-12-03']);
 assert.equal(flat.links,facade.links);
 assert.throws(()=>C.updateBaselineDates(archived,task,'2026-12-06','2026-12-03'),/базовые даты/);
});

test('A weekly correction works with both sign conventions and keeps the reason off paper',()=>{
 const day='2026-11-24',before={finish:'2026-12-05'},after={...row.after,comment:'Рабочий комментарий'};
 const compare=(sign='finish-minus-plan',edits=[],base='v1')=>C.applyFinishObservation([{...row,before,after,was:4}],null,sign,edits,base,day)[0];
 const edit={taskId:'a',day,baselineId:'v1',baselineFinish:'2026-12-01',deviation:6,reason:'Сверка с журналом'};
 assert.equal(compare().change,5);
 const adjusted=compare('finish-minus-plan',[edit]);
 assert.equal(adjusted.change,3);
 assert.equal(adjusted.finishObservation.original,4);
 assert.equal(adjusted.before,before);
 assert.equal(adjusted.after,after);
 assert.equal(compare('plan-minus-finish',[{...edit,deviation:-6}]).change,3);
 assert.equal(compare('finish-minus-plan',[edit],'v2').was,4);
 assert.equal(compare('finish-minus-plan',[edit,{...edit,revoked:true}]).was,4);
 assert.match(C.cutCell(adjusted,'was',{editDeviation:true}),/data-deviation-cut="a"/);
 const options={paper:'A3',firstDate:day,secondDate:'2026-12-01',baseline:'План Excel',showCorrectionNotes:true,cutColumns:{correction:true}};
 const paper=C.reportHtml([{rows:[adjusted]}],options);
 assert.match(paper,/Рабочий комментарий/);
 assert.match(paper,/\+6 дн\./);
 assert.match(C.cutCell(adjusted,'was'),/исходно \+4 дн/);
 assert.doesNotMatch(paper,/Сверка с журналом|data-deviation-cut|исходно|Уточнен[ои]|Базовый план:|План Excel/);
 assert.doesNotMatch(C.reportHtml([{rows:[adjusted]}],{...options,cutColumns:{comment:false}}),/Рабочий комментарий/);
});
