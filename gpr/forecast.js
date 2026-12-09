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
 const monthFormat=new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',month:'short',year:'numeric'});
 const forecastCritical=$('forecastCritical');
 forecastCritical.onchange=()=>{if(current)renderGantt(read());};
 function forecastPath(input){
  const previous=new Map(),transition=input.transition==='finish',lag=Number(input.gap);
  const nodes=current.jobs.map(job=>{
   const pred=previous.get(job.flow);
   previous.set(job.flow,job.number);
   return {id:job.number,start:job.start.offset,finish:job.finish.offset,job,
    preds:pred?[{id:pred,lag,type:transition?'ОН':'НН'}]:[]};
  });
  return window.GPR_CRITICAL_PATH.analyse(nodes,{modelled:true,
   gap:(source,successor)=>successor.job.workStart-source.job.workStart-(transition?source.job.days:0)-lag});
 }
 function renderGantt(input){
  const horizon=current.finish+1,detail=$('scale').value==='detail',path=forecastCritical.checked?forecastPath(input):null;
  const ticks=detail&&horizon<=60?1:[1,2,3,7,14,30,60,90,180,365,730,1460,3650].find(n=>n>=horizon/(detail?25:12))||Math.ceil(horizon/10);
  const rows=new Map();
  for(const job of current.jobs){
   if(!rows.has(job.sequence))rows.set(job.sequence,[]);
   rows.get(job.sequence).push(job);
  }
  const offsets=[0];
  for(let day=ticks;day<horizon-1;day+=ticks){
   if(horizon-1-day>=Math.max(1,Math.floor(ticks/2)))offsets.push(day);
  }
  if(horizon>1)offsets.push(horizon-1);
  const columns=offsets.map((day,i)=>{
   const last=i===offsets.length-1&&i>0,when=dateAt(input.start,day);
   return `<span class="time-tick${last?' time-end':''}" style="left:${last?100:day/horizon*100}%" title="${dateFormat.format(when)} · день ${day+1}"><b>${shortDate.format(when)}</b><small>${day+1}-й день</small></span>`;
  }).join('');
  const months=[],monthOffsets=[];
  for(let day=0;day<horizon;){
   const date=dateAt(input.start,day);
   const end=Math.min(horizon,day+Math.round((Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1)-date.getTime())/86400000));
   months.push(`<span style="left:${day/horizon*100}%;width:${(end-day)/horizon*100}%" title="${esc(monthFormat.format(date))}">${esc(monthFormat.format(date))}</span>`);
   if(day)monthOffsets.push(day);
   day=end;
  }
  const grid=offsets.slice(1,-1).map(d=>`<i style="left:${d/horizon*100}%"></i>`).concat(
   monthOffsets.map(d=>`<i class="month-line" style="left:${d/horizon*100}%"></i>`)).join('');
  const dateCell=(job,edge)=>`<time datetime="${job[edge].date}" title="${dates(job[edge].date)}">${dates(job[edge].date)}</time>`;
  const html=[...rows].map(([seq,jobs])=>`<div class="g-row"><div class="launch">${seq}-й запуск<small>№ ${jobs.map(j=>j.number).join(', ')}</small></div><div class="g-dates">${jobs.map(j=>dateCell(j,'start')).join('')}</div><div class="g-dates">${jobs.map(j=>dateCell(j,'finish')).join('')}</div><div class="lanes"><div class="time-grid" aria-hidden="true">${grid}</div>${jobs.map(j=>`<div class="lane"><button class="bar${path?.critical.has(j.number)?' critical-driving':''}" data-job="${j.number}" style="left:${j.start.offset/horizon*100}%;width:${(j.finish.offset-j.start.offset+1)/horizon*100}%;--color:hsl(${210-j.flow*15%180} 64% ${j.flow%2?40:35}%)" title="Поток ${j.flow} · ${dates(j.start.date)} — ${dates(j.finish.date)}">№ ${j.number}</button></div>`).join('')}</div></div>`).join('');
  $('gantt').style.minWidth=detail?Math.min(7500,Math.max(980,horizon*54))+'px':'';
  $('gantt').innerHTML=`<div class="g-row g-head"><div class="launch">Позиции</div><div class="g-date-heading">Начало</div><div class="g-date-heading">Окончание</div><div><div class="month-scale">${months.join('')}</div><div class="time">${columns}</div></div></div>${html}`;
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
  }).join('')}${editable?'<th></th>':''}</tr></thead><tbody>${steps.map((step,r)=>`<tr><th>${editable?`<textarea data-name="${r}" rows="1" maxlength="240" aria-label="Этап ${r+1}">${esc(step.name)}</textarea>`:esc(step.name)}</th>${Array.from({length:to-from},(_,i)=>{
   const c=from+i,value=step.values[c]||'';
   return `<td class="${value?'active':''} ${c>=job.days?'outside':''}">${editable?`<input data-cell="${r},${c}" value="${esc(value)}" aria-label="Этап ${r+1}, день ${c+1}">`:esc(value)}</td>`;
  }).join('')}${editable?`<td><button data-remove="${r}" aria-label="Удалить этап ${r+1}">×</button></td>`:''}</tr>`).join('')}</tbody></table>`;
  const portrait=$('forecastPreview').open&&$('previewOrientation').value==='portrait';
  const size=portrait?(paper.value==='A4'?12:17):(paper.value==='A4'?17:24);
  $('matrix').innerHTML=heading+`<div class="scroll no-print">${matrix(0,span,true)}</div><div class="only-print">${Array.from({length:Math.ceil(span/size)},(_,i)=>matrix(i*size,Math.min(span,(i+1)*size),false)).join('')}</div>`;
  for(const name of $('matrix').querySelectorAll('[data-name]'))sizeName(name);
 }
 function sizeName(el){el.style.height='auto';el.style.height=el.scrollHeight+'px';}
 form.oninput=()=>{render();holidays.update();};form.onsubmit=e=>e.preventDefault();
 $('scale').onchange=()=>current&&renderGantt(read());
 $('job').onchange=e=>{selected=+e.target.value;renderMatrix();};
 $('gantt').onclick=e=>{if(e.target.dataset.job){selected=+e.target.dataset.job;$('job').value=selected;renderMatrix();$('detail').scrollIntoView();}};
 $('matrix').oninput=e=>{
  if(e.target.dataset.name!==undefined){steps[e.target.dataset.name].name=e.target.value;sizeName(e.target);}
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
  steps=JSON.parse(JSON.stringify(scenario.steps||[]));selected=1;comparison=null;render();holidays.update();
 };
 $('compare').onclick=()=>{
  const name=$('saved').value;
  comparison=Object.hasOwn(saved,name)?saved[name]:null;
  if(current)renderComparison(read());
 };
 $('printDetail').onchange=paper.onchange=()=>{if(current)renderMatrix();};
 const preview=$('forecastPreview'),sheets=$('previewSheets'),previewPaper=$('previewPaper'),layout=$('previewLayout');
 const sliders=['previewFont','previewRows','previewDetailRows','previewWidth','previewZoom'].map($);
 const fillGantt=$('previewFillGantt'),fillDetail=$('previewFillDetail'),orientation=$('previewOrientation'),showGantt=$('previewShowGantt'),printCritical=$('previewCriticalPath');
 let previewTitle='',previewTitleSize=16;
 function sheetTitle(){
  const title=clone($('reportTitle'));
  title.dataset.printTitle='';
  title.textContent=previewTitle;
  return title;
 }
 const clone=node=>{
  const copy=node.cloneNode(true);
  if(copy.id){copy.classList.add('sheet-'+copy.id);copy.removeAttribute('id');}
  return copy;
 };
 function stretchPage(page){
  const selector=[fillGantt.checked&&showGantt.checked?'.sheet-gantt .g-row:not(.g-head)':'',fillDetail.checked?'.sheet-detail tbody tr':''].filter(Boolean).join(',');
  if(!selector||!page.lastElementChild)return;
  const rows=[...page.querySelectorAll(selector)];
  if(!rows.length)return;
  const bounds=page.getBoundingClientRect(),zoom=bounds.height/page.clientHeight;
  const bottom=(page.lastElementChild.getBoundingClientRect().bottom-bounds.top)/zoom;
  const extra=Math.floor((page.clientHeight-bottom-parseFloat(getComputedStyle(page).paddingBottom)-2)/rows.length);
  if(extra<=0)return;
  const sizes=rows.map(row=>row.getBoundingClientRect().height/zoom+extra);
  if(rows.length)page.classList.add('sheet-stretched');
  rows.forEach((row,i)=>{
   row.style[row.matches('tr')?'height':'minHeight']=sizes[i]+'px';
  });
  if(page.scrollHeight>page.clientHeight+1){
   page.classList.remove('sheet-stretched');
   rows.forEach(row=>{row.style.removeProperty('height');row.style.removeProperty('min-height');});
  }
 }
 function renderPreview(){
  if(!preview.open||!current)return;
  paper.value=previewPaper.value;
  $('printDetail').checked=layout.value!=='none';
  renderMatrix();
  const a4=paper.value==='A4',portrait=orientation.value==='portrait';
  fillGantt.disabled=printCritical.disabled=!showGantt.checked;
  const [font,rows,detailRows,width,zoom]=sliders.map(slider=>{
   slider.nextElementSibling.textContent=slider.value+'%';
   return Number(slider.value);
  });
  const box=portrait?{width:a4?190:277,height:a4?276:399}:{width:a4?277:400,height:a4?189:276};
  for(const [property,value] of Object.entries({
   '--sheet-width':box.width+'mm','--sheet-height':box.height+'mm',
   '--print-title-size':previewTitleSize+'pt','--print-font':font/100,'--print-rows':rows/100,'--print-detail-rows':detailRows/100,'--print-table-width':width+'%','--preview-zoom':zoom/100
  }))sheets.style.setProperty(property,value);
  let style=$('printSize');
  if(!style){style=document.createElement('style');style.id='printSize';document.head.append(style);}
  style.textContent='@page{size:'+(a4?'A4':'A3')+' '+(portrait?'portrait':'landscape')+';margin:10mm}';
  sheets.replaceChildren();
  const addPage=()=>{
   const page=document.createElement('article');
   page.className='forecast-sheet';sheets.append(page);return page;
  };
  const full=page=>page.scrollHeight>page.clientHeight+1;
  let page=addPage();
  const gantt=$('gantt'),path=showGantt.checked&&printCritical.checked?forecastPath(read()):null;
  const copyGanttRow=source=>{
   const row=clone(source);
   if(!showGantt.checked)row.lastElementChild.remove();
   else for(const bar of row.querySelectorAll('[data-job]'))bar.classList.toggle('critical-driving',!!path?.critical.has(Number(bar.dataset.job)));
   return row;
  };
  const overview=continued=>{
   page.append(sheetTitle());
   if(!continued){page.append(clone($('assumptions')),clone($('kpis')));if(!$('comparison').hidden)page.append(clone($('comparison')));}
   const h=document.createElement('h3');const label=showGantt.checked?'Диаграмма Ганта':'Сроки позиций';h.textContent=continued?label+' · продолжение':label;
   page.append(h);
   const host=document.createElement('div');host.className=showGantt.checked?'sheet-gantt':'sheet-gantt sheet-dates-only';host.append(copyGanttRow(gantt.firstElementChild));page.append(host);
   return host;
  };
  let target=overview(false);
  for(const source of [...gantt.children].slice(1)){
   const row=copyGanttRow(source);
   target.append(row);
   if(full(page)&&target.children.length>2){row.remove();page=addPage();target=overview(true);target.append(row);}
  }
  const tables=[...$('matrix').querySelectorAll('.only-print table')];
  if(layout.value!=='none'&&tables.length){
   const matrixCaption=$('matrix').querySelector('.detail-caption');
   const matrixWarning=$('matrix').querySelector('.warning');
   const matrixPart=(source,continued)=>{
    const section=document.createElement('section');section.className='sheet-detail';
    const title=document.createElement('h3');title.textContent=continued?'Работы внутри позиции · продолжение':'Работы внутри позиции';
    if(!page.children.length)section.append(sheetTitle());
    section.append(title,clone(matrixCaption));
    if(matrixWarning)section.append(clone(matrixWarning));
    const table=clone(source);table.tBodies[0].replaceChildren();section.append(table);page.append(section);
    return {section,body:table.tBodies[0]};
   };
   for(const [index,source] of tables.entries()){
    if(index||layout.value==='separate')page=addPage();
    let part=matrixPart(source,index>0);
    for(const row of source.tBodies[0].rows)part.body.append(clone(row));
    if(!full(page))continue;
    part.section.remove();
    if(page.children.length)page=addPage();
    part=matrixPart(source,index>0);
    for(const row of source.tBodies[0].rows){
     const copy=clone(row);part.body.append(copy);
     if(!full(page))continue;
     copy.remove();
     if(!part.body.rows.length)part.section.remove();
     page=addPage();part=matrixPart(source,index>0||part.body.rows.length>0);part.body.append(copy);
    }
   }
  }
  for(const [i,sheet] of [...sheets.children].entries()){
   stretchPage(sheet);
   const footer=document.createElement('footer');footer.textContent='Лист '+(i+1)+' из '+sheets.children.length;sheet.append(footer);
  }
  $('previewCount').textContent='Листов: '+sheets.children.length;
 }
 let frame=null;
 function schedulePreview(){
  if(frame!==null)cancelAnimationFrame(frame);
  frame=requestAnimationFrame(()=>{frame=null;renderPreview();});
 }
 for(const slider of sliders.slice(0,-1))slider.oninput=schedulePreview;
 const zoomSlider=sliders.at(-1);
 zoomSlider.oninput=()=>{
  zoomSlider.nextElementSibling.textContent=zoomSlider.value+'%';
  sheets.style.setProperty('--preview-zoom',Number(zoomSlider.value)/100);
 };
 previewPaper.onchange=orientation.onchange=showGantt.onchange=printCritical.onchange=layout.onchange=fillGantt.onchange=fillDetail.onchange=renderPreview;
 $('print').onclick=()=>{
  if(!current)return;
  previewPaper.value=paper.value;
  printCritical.checked=forecastCritical.checked;
  if(!$('printDetail').checked)layout.value='none';
  else if(layout.value==='none')layout.value='auto';
  previewTitle=$('reportTitle').textContent;
  previewTitleSize=16;
  window.GPR_PRINT_TITLE?.mount(preview.querySelector('.preview-tools'),{title:previewTitle,size:previewTitleSize,onChange:(title,size)=>{
   previewTitle=title;
   previewTitleSize=size;
   schedulePreview();
  }});
  preview.showModal();renderPreview();
 };
 $('previewPrint').onclick=()=>{
  if(frame!==null){cancelAnimationFrame(frame);frame=null;renderPreview();}
  window.print();
 };
 $('previewClose').onclick=()=>preview.close();
 const holidays=window.GPR_HOLIDAYS.mount(form.elements.start.closest('label'),()=>{
  if(!current)return null;
  const start=form.elements.start.value;
  return [start,window.GPR_FORECAST.format(dateAt(start,current.finish))];
 });
 scenarios();render();
})();
