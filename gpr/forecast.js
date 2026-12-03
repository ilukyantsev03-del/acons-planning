'use strict';
(()=>{
 const $=id=>document.getElementById(id),form=$('inputs'),paper=$('paper');
 const {calculate,parseMatrix,dateAt}=window.GPR_FORECAST;
 const dateFormat=new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC'});
 const shortDate=new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',day:'2-digit',month:'2-digit'});
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow'}).format(new Date());
 form.elements.start.value=today;
 const key='liv-forecast-v1',read=()=>Object.fromEntries(new FormData(form));
 let steps=[],saved={},current=null,comparison=null,selected=1;
 try{saved=JSON.parse(localStorage.getItem(key))||{};}catch{}
 function dates(value,short=false){return (short?shortDate:dateFormat).format(dateAt(value,0));}
 function scenarios(){
  $('saved').innerHTML='<option value="">Сохранённые варианты</option>'+Object.keys(saved).map(name=>`<option>${esc(name)}</option>`).join('');
 }
 function selectedJob(){return current?.jobs.find(j=>j.number===selected)||current?.jobs[0];}
 function render(){
  const input=read();
  $('durationField').hidden=input.basis==='rate';$('rateField').hidden=input.basis!=='rate';
  try{current=calculate(input);}
  catch(e){current=null;$('report').hidden=true;$('error').hidden=false;$('error').textContent=e.message;$('print').disabled=true;return;}
  $('print').disabled=false;$('error').hidden=true;$('report').hidden=false;
  $('reportTitle').textContent=input.title||'Прогноз';
  const unit=input.unit||'ед.',calendar=form.elements.calendar.selectedOptions[0].textContent;
  $('assumptions').textContent=`${input.quantity} ${unit} · ${input.flows} пот. · ${input.basis==='rate'?input.rate+' '+unit+'/день на поток':current.duration+' дн. на позицию'} · ${input.transition==='finish'?'После окончания':'От начала'} + ${input.gap} дн. · ${calendar}${+input.stagger?' · Сдвиг потоков '+input.stagger+' дн.':''}`;
  $('kpis').innerHTML=[
   ['Последний запуск',dates(current.jobs.find(j=>j.start.offset===current.lastStart).start.date)+' · день '+(current.lastStart+1)],
   ['Окончание',dates(current.jobs.find(j=>j.finish.offset===current.finish).finish.date)+' · день '+(current.finish+1)],
   ['Одновременно в работе','До '+current.peak+' поз.']
  ].map(([label,value])=>`<div><small>${label}</small><strong>${value}</strong></div>`).join('')+
   (current.overload===null?'':`<p class="warning">Превышен лимит ${current.limit} на ${current.overload+1}-й день. Максимум по сценарию — ${current.peak}.</p>`);
  renderGantt(input);
  $('job').innerHTML=current.jobs.map(j=>`<option value="${j.number}">№ ${j.number} · поток ${j.flow} · ${dates(j.start.date)}</option>`).join('');
  selected=selectedJob().number;$('job').value=selected;renderMatrix();
  renderComparison(input);
 }
 function renderGantt(input){
  const horizon=current.finish+1,detail=$('scale').value==='detail',width=detail?Math.min(7500,Math.max(800,horizon*13)):0;
  const target=horizon/12,tick=[1,2,3,7,14,30,60,90,180,365,730,1460,3650].find(n=>n>=target)||Math.ceil(target);
  const rows=new Map();
  for(const job of current.jobs){
   if(!rows.has(job.sequence))rows.set(job.sequence,[]);
   rows.get(job.sequence).push(job);
  }
  const header=Array.from({length:Math.ceil(horizon/tick)},(_,i)=>`<span style="left:${i*tick/horizon*100}%">${i*tick+1}</span>`).join('');
  const html=[...rows].map(([seq,jobs])=>`<div class="g-row"><div class="launch">${seq}-й запуск<small>№ ${jobs.map(j=>j.number).join(', ')}</small></div><div class="lanes" style="--step:${tick/horizon*100}%">${jobs.map(j=>`<div class="lane"><button class="bar" data-job="${j.number}" style="left:${j.start.offset/horizon*100}%;width:${(j.finish.offset-j.start.offset+1)/horizon*100}%;--color:hsl(${210-j.flow*15%180} 64% ${j.flow%2?40:35}%)" title="Поток ${j.flow} · ${dates(j.start.date)} — ${dates(j.finish.date)}">№ ${j.number}</button></div>`).join('')}</div></div>`).join('');
  $('gantt').style.minWidth=width?width+'px':'';
  $('gantt').innerHTML=`<div class="g-row g-head"><div class="launch">Позиции</div><div class="time">${header}</div></div>${html}`;
 }
 function renderComparison(input){
  const target=$('comparison');target.hidden=!comparison;
  if(!comparison)return;
  try{
   const other=calculate(comparison.input);
   const item=(name,r)=>`<tr><th>${esc(name)}</th><td>${r.jobs.length}</td><td>${dates(r.jobs.find(j=>j.finish.offset===r.finish).finish.date)}</td><td>${r.finish+1}</td><td>${r.peak}</td></tr>`;
   target.innerHTML='<thead><tr><th>Вариант</th><th>Позиций</th><th>Окончание</th><th>Календарных дней</th><th>Пик фронтов</th></tr></thead><tbody>'+item(input.title||'Текущий',current)+item(comparison.input.title,other)+'</tbody>';
  }catch{target.hidden=true;}
 }
 function renderMatrix(){
  const job=selectedJob(),span=Math.max(job?.days||current.duration,...steps.map(s=>s.values.findLastIndex(Boolean)+1)),printed=$('printDetail').checked;
  $('detail').classList.toggle('print-omit',!printed);
  if(!steps.length){$('matrix').innerHTML='<p class="no-print">Раскладка пока пуста.</p>';$('detail').classList.add('print-omit');return;}
  const heading=`<p class="detail-caption">Позиция № ${job.number} · поток ${job.flow} · ${dates(job.start.date)} — ${dates(job.finish.date)} · ${job.days} дн.</p>`+
   (span>job.days?'<p class="warning">Часть этапов выходит за пределы длительности выбранной позиции.</p>':'');
  const matrix=(from,to,editable)=>`<table class="matrix"><thead><tr><th>Наименование работ</th>${Array.from({length:to-from},(_,i)=>{
   const day=from+i,date=day<job.days?dates(current.dateFor(job.workStart+day).date,true):'—';
   return `<th${day>=job.days?' class="outside"':''}>${day+1}<small>${date}</small></th>`;
  }).join('')}${editable?'<th></th>':''}</tr></thead><tbody>${steps.map((step,r)=>`<tr><th>${editable?`<input data-name="${r}" value="${esc(step.name)}" aria-label="Этап ${r+1}">`:esc(step.name)}</th>${Array.from({length:to-from},(_,i)=>{
   const c=from+i,value=step.values[c]||'';
   return `<td class="${value?'active':''} ${c>=job.days?'outside':''}">${editable?`<input data-cell="${r},${c}" value="${esc(value)}" aria-label="Этап ${r+1}, день ${c+1}">`:esc(value)}</td>`;
  }).join('')}${editable?`<td><button data-remove="${r}" aria-label="Удалить этап ${r+1}">×</button></td>`:''}</tr>`).join('')}</tbody></table>`;
  const size=paper.value==='A4'?17:24;
  $('matrix').innerHTML=heading+`<div class="scroll no-print">${matrix(0,span,true)}</div><div class="only-print">${Array.from({length:Math.ceil(span/size)},(_,i)=>matrix(i*size,Math.min(span,(i+1)*size),false)).join('')}</div>`;
 }
 form.oninput=render;form.onsubmit=e=>e.preventDefault();
 $('scale').onchange=()=>current&&renderGantt(read());
 $('job').onchange=e=>{selected=+e.target.value;renderMatrix();};
 $('gantt').onclick=e=>{if(e.target.dataset.job){selected=+e.target.dataset.job;$('job').value=selected;renderMatrix();$('detail').scrollIntoView();}};
 $('matrix').oninput=e=>{
  if(e.target.dataset.name!==undefined)steps[e.target.dataset.name].name=e.target.value;
  if(e.target.dataset.cell){
   const [r,c]=e.target.dataset.cell.split(',').map(Number);
   steps[r].values[c]=e.target.value;
   e.target.closest('td').classList.toggle('active',!!e.target.value);
  }
 };
 $('matrix').onclick=e=>{if(e.target.dataset.remove!==undefined){steps.splice(+e.target.dataset.remove,1);renderMatrix();}};
 $('addStep').onclick=()=>{if(current&&steps.length<200){steps.push({name:'',values:Array(selectedJob().days).fill('')});renderMatrix();$('matrix').querySelector('[data-name="'+(steps.length-1)+'"]')?.focus();}};
 const sample=[['Подбетонка камеры',1,['10ч']],['Изоляция камеры',2,['20ч']],['Стяжка камеры',3,['10ч']],
  ['Армирование плиты днища камеры',4,['40ч','40ч','30ч','30ч']],['Опалубка плиты камеры',8,['30ч','30ч']],
  ['Бетонирование плиты днища камеры',10,['20ч']],['Армирование стен камеры',11,['30ч','30ч','30ч']],
  ['Монтаж закладных деталей стен камеры',14,['20ч']],['Опалубка стен камеры',15,['30ч','30ч','30ч']]];
 $('sample').onclick=()=>{
  if(steps.length&&!confirm('Заменить текущую раскладку примером?'))return;
  steps=sample.map(([name,first,values])=>({name,values:[...Array(first-1).fill(''),...values]}));if(current)renderMatrix();
 };
 $('file').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  const status=$('importStatus');
  try{
   if(file.size>15*1024*1024)throw Error('Максимальный размер файла — 15 МБ.');
   if(!window.XLSX)throw Error('Модуль Excel не загрузился. Обновите страницу и повторите импорт.');
   const x=window.XLSX,book=x.read(await file.arrayBuffer(),{type:'array',cellStyles:true,sheetRows:1000,codepage:65001});
   let found=null,error=null;
   for(const name of book.SheetNames){
    const sheet=book.Sheets[name];
    try{
     const range=x.utils.decode_range(sheet['!ref']||'A1');
     range.s={r:0,c:0};range.e.c=Math.min(range.e.c,600);
     const data=x.utils.sheet_to_json(sheet,{header:1,defval:'',range});
     const fill=(r,c)=>sheet[x.utils.encode_cell({r,c})]?.s?.patternType==='solid';
     found={...parseMatrix(data,fill),name};break;
    }catch(err){error=err;}
   }
   if(!found)throw error||Error('В книге нет листов.');
   if(steps.length&&!confirm('Заменить текущую раскладку данными из файла?'))return;
   steps=found.steps;
   status.textContent=`«${found.name}» · загружено этапов: ${steps.length} · дней в таблице: ${found.days}.`;
   if(current)renderMatrix();
  }catch(error){status.textContent=error.message||String(error);}
 };
 $('save').onclick=()=>{
  const input=read(),name=input.title.trim();
  if(!current||!name){$('scenarioStatus').textContent='Задайте название и параметры сценария.';return;}
  if(Object.hasOwn(saved,name)&&!confirm('Заменить сохранённый вариант «'+name+'»?'))return;
  const next={...saved,[name]:{input,steps}};
  try{localStorage.setItem(key,JSON.stringify(next));saved=next;scenarios();$('saved').value=name;$('scenarioStatus').textContent='Сохранено в этом браузере.';}
  catch{$('scenarioStatus').textContent='Браузер не смог сохранить вариант.';}
 };
 $('open').onclick=()=>{
  const scenario=Object.hasOwn(saved,$('saved').value)?saved[$('saved').value]:null;
  if(!scenario)return;
  for(const [k,v] of Object.entries(scenario.input))if(form.elements[k])form.elements[k].value=v;
  steps=JSON.parse(JSON.stringify(scenario.steps||[]));selected=1;comparison=null;render();
 };
 $('compare').onclick=()=>{
  const name=$('saved').value;
  comparison=Object.hasOwn(saved,name)?saved[name]:null;
  if(current)renderComparison(read());
 };
 $('printDetail').onchange=paper.onchange=()=>{if(current)renderMatrix();};
 $('print').onclick=()=>{
  if(!current)return;
  let style=$('printSize');
  if(!style){style=document.createElement('style');style.id='printSize';document.head.append(style);}
  style.textContent='@page{size:'+(paper.value==='A4'?'A4':'A3')+' landscape;margin:10mm}';
  renderMatrix();window.print();
 };
 scenarios();render();
})();
