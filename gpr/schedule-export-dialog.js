'use strict';
(function(root){
function openExport({title,selection,all,period,detailed,canExport=()=>true,modal,copyCells}){
 const xlsx=root.GPR_SCHEDULE_XLSX,fields=new Map(xlsx.fields.map(c=>[c.key,c.label]));
 const showFacts=all.some(r=>r.actualStart||r.actualFinish);
 const defaultColumns=new Set([...xlsx.defaults,...(showFacts?['actualStart','actualFinish']:[])]);
 const columns=[
  ['Работы',['num','percent','status','days']],
  ['Сроки',['start','finish','baseStart','baseFinish','actualStart','actualFinish','shift']],
  ['Дополнительно',['contractor','resource','note']]
 ];
 const dialog=modal(`<header class="schedule-export-header">
  <div><h2 id="schedule-export-title">Выгрузка графика</h2><p data-export-title></p></div>
  <button type="button" class="btn schedule-export-close" data-close aria-label="Закрыть">×</button>
 </header>
 <div class="schedule-export-settings">
  <label class="schedule-export-option"><strong>Состав выгрузки</strong><select data-scope>
   <option value="selection">Текущая выборка</option><option value="all">Весь график</option>
  </select></label>
  <label class="schedule-export-option schedule-export-calendar">
   <input type="checkbox" data-gantt><span><strong>Календарная сетка</strong><small>Добавить Гант справа от таблицы</small></span>
  </label>
 </div>
 <div class="schedule-export-columns">
  <div class="schedule-export-columns-title"><h3>Столбцы Excel</h3><span>«Работа / раздел» включён всегда</span></div>
  <div class="schedule-export-column-groups">${columns.map(([label,keys])=>`
   <fieldset><legend>${label}</legend>${keys.filter(key=>fields.has(key)).map(key=>`
    <label class="schedule-export-check"><input type="checkbox" value="${key}" data-column ${defaultColumns.has(key)?'checked':''}> <span>${fields.get(key)}</span></label>
   `).join('')}</fieldset>`).join('')}</div>
 </div>
 <details class="schedule-export-preview"><summary>Предпросмотр для копирования</summary><textarea aria-label="Таблица для вставки" readonly rows="6"></textarea></details>
 <p class="schedule-export-status" role="status" aria-live="polite"></p>
 <footer class="schedule-export-footer">
  <span class="schedule-export-count" data-summary></span><div class="schedule-export-buttons">
   <button type="button" class="btn" data-csv>CSV · весь график</button><button type="button" class="btn" data-copy>Копировать таблицу</button><button type="button" class="btn dark" data-xlsx>Скачать Excel</button>
  </div>
 </footer>`);
 dialog.classList.add('schedule-export-dialog');
 dialog.setAttribute('aria-labelledby','schedule-export-title');
 dialog.querySelector('[data-export-title]').textContent=title;
 const $=selector=>dialog.querySelector(selector),area=$('textarea'),scope=$('[data-scope]'),status=$('[role=status]'),comments=$('[data-column][value=note]');
 const button=$('[data-xlsx]'),copy=$('[data-copy]');
 const current=()=>scope.value==='all'?all:selection;
 let working=false;
 const update=()=>{
  const rows=current();
  area.value=copyCells(rows,comments.checked);
  $('[data-summary]').textContent=`Работ и вех: ${rows.filter(r=>!r.group).length}`;
  button.disabled=working||!rows.length;
  copy.disabled=!rows.length;
  status.textContent=rows.length?'':'В выборке нет работ. Измените фильтры или выберите весь график.';
 };
 scope.onchange=comments.onchange=update;update();
 copy.onclick=async()=>{
  if(!canExport())return;
  try{await navigator.clipboard.writeText(area.value);status.textContent='Таблица скопирована. Вставьте её в ячейку A1 Google Таблиц.';}
  catch{area.closest('details').open=true;area.focus();area.select();status.textContent='Таблица выделена. Нажмите Ctrl+C, затем вставьте её в Google Таблицы.';}
 };
 button.onclick=async()=>{
  if(!canExport())return;
  const rows=current(),selected=[...dialog.querySelectorAll('[data-column]:checked')].map(e=>e.value);
  const gantt=$('[data-gantt]').checked;
  working=true;button.disabled=true;status.textContent='Подготовка Excel…';
  try{
   await xlsx.download(rows,{title,selected,gantt,period:scope.value==='selection'?period:null,canExport});
   status.textContent='Excel скачан.';
  }catch(e){status.textContent=e.message;}finally{working=false;button.disabled=!current().length;}
 };
 $('[data-csv]').onclick=()=>{if(canExport())detailed();};
 $('[data-close]').onclick=()=>dialog.close();
 dialog.showModal();
}
root.GPR_SCHEDULE_EXPORT_DIALOG=openExport;
})(window);
