'use strict';
(function(root){
const ADD='__add_schedule__';
const HEADERS=['Наименование работ','Готовность','Длительность','Дней','Начало','Окончание'];
const DAY=86400000;
const text=value=>String(value??'');
const normalized=value=>text(value).toLowerCase().replace(/ё/g,'е').replace(/[,.:]/g,'').trim();
const aliases={
 name:['наименование работ','наименование работы','название работы','работа','название','задача'],
 percent:['готовность','готовность %','% выполнения','выполнено %','прогресс'],
 start:['начало','текущее начало','начало (текущий план)','дата начала'],
 finish:['окончание','текущее окончание','дата окончания','финиш'],
 level:['уровень','вложенность','уровень структуры'],
 note:['комментарий','примечание','примечания']
};
function readDelimited(source){
 const data=source.replace(/^\ufeff/,'');
 const header=data.split(/\r?\n/,1)[0];
 const delimiter=header.includes('\t')?'\t':header.includes(';')?';':header.includes(',')?',':'\t';
 const lines=[];let row=[],cell='',quoted=false;
 for(let i=0;i<data.length;i++){
  const char=data[i];
  if(char==='"'&&(quoted||!cell)){
   if(quoted&&data[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;
  }else if(!quoted&&(char===delimiter||char==='\n'||char==='\r')){
   row.push(cell);cell='';
   if(char!==delimiter){lines.push(row);row=[];if(char==='\r'&&data[i+1]==='\n')i++;}
  }else cell+=char;
 }
 if(quoted)throw Error('Проверьте кавычки в таблице.');
 row.push(cell);lines.push(row);
 return lines;
}
function date(value,excelDate){
 if(!text(value).trim()||text(value).trim()==='—')return '';
 let result=text(value).trim(),match;
 if(value instanceof Date&&Number.isFinite(value.getTime())){
  result=[value.getFullYear(),value.getMonth()+1,value.getDate()].map(n=>text(n).padStart(2,'0')).join('-');
 }else if(typeof value==='number'&&excelDate){
  const decoded=excelDate(value);
  if(!decoded)throw Error('Не удалось прочитать дату Excel.');
  result=[decoded.y,decoded.m,decoded.d].map(n=>text(n).padStart(2,'0')).join('-');
 }else if((match=result.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/))){
  result=[match[3].length===2?'20'+match[3]:match[3],match[2].padStart(2,'0'),match[1].padStart(2,'0')].join('-');
 }
 const timestamp=Date.parse(result+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(result)||!Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,10)!==result||result<'1900-01-01'||result>'2200-12-31')throw Error('Проверьте дату «'+value+'».');
 return result;
}
function parseRows(grid,{excelDate,percentCell,outlineLevel}={}){
 const fields=row=>Object.fromEntries(Object.entries(aliases).map(([field,names])=>[field,row.findIndex(cell=>names.includes(normalized(cell)))]));
 const header=grid.slice(0,30).findIndex(row=>fields(row).name>=0);
 if(header<0)throw Error('Добавьте столбец «Наименование работ».');
 const col=fields(grid[header]);
 const rows=[];
 for(let i=header+1;i<grid.length;i++){
  const row=grid[i],raw=text(row[col.name]),name=raw.trim();
  if(!name&&row.every(value=>!text(value).trim()))continue;
  try{
   if(!name||name.length>500)throw Error('Укажите наименование работы до 500 символов.');
   const whitespace=raw.match(/^\s*/)[0].length;
   const level=col.level>=0?Number(row[col.level]||0):Math.max(outlineLevel?.(i)??0,Math.floor(whitespace/2));
   if(!Number.isInteger(level)||level<0||level>20||level>(rows.length?rows.at(-1).level+1:0))throw Error('Уровни начинаются с 0 и увеличиваются на один.');
   const start=date(row[col.start],excelDate),finish=date(row[col.finish],excelDate);
   if(Boolean(start)!==Boolean(finish)||finish<start||start&&(Date.parse(finish)-Date.parse(start))/DAY>=20000)throw Error('Укажите обе даты и проверьте порядок и длительность.');
   const rawPercent=row[col.percent];
   const percent=percentCell?.(i,col.percent)?100*Number(rawPercent):Number(text(rawPercent).trim().replace(/\s*%$/,'').replace(',','.'));
   if(!Number.isFinite(percent)||percent<0||percent>100)throw Error('Готовность должна быть от 0 до 100%.');
   const note=text(row[col.note]).trim();
   if(note.length>5000)throw Error('Комментарий превышает 5000 символов.');
   rows.push({name,level,start,finish,percent:Math.round(percent*10000)/10000,note});
   if(rows.length>2000)throw Error('В одном графике может быть до 2000 строк.');
  }catch(e){throw Error('Строка '+(i+1)+'. '+e.message);}
 }
 if(!rows.length)throw Error('Добавьте хотя бы одну работу.');
 return rows;
}
function treeExport(tasks,map){
 const children=new Map();
 for(const t of tasks){if(!children.has(t.parent))children.set(t.parent,[]);children.get(t.parent).push(t);}
 for(const rows of children.values())rows.sort((a,b)=>a.order-b.order||a.num-b.num);
 const result=[];
 function walk(entries,depth){
  for(const task of entries){
   if(task.hidden)continue;
   result.push({...map(task),depth,group:!!task.summary});
   walk(children.get(task.id)||[],depth+1);
  }
 }
 const top=children.get(null)||[];
 for(const task of top)if(task.summary&&top.length===1)walk(children.get(task.id)||[],0);else walk([task],0);
 return result;
}
const fmtDate=s=>s?s.split('-').reverse().join('.'):'';
const fmtNumber=(n,d=0)=>n==null?'':n.toLocaleString('ru-RU',{useGrouping:false,minimumFractionDigits:d,maximumFractionDigits:Math.max(d,2)});
function copyCells(rows,comments){
 const safe=value=>/^[\s]*[=+@-]/.test(value)?"'"+value:value;
 const plain=value=>safe(text(value)).replace(/[\r\n\t]+/g,' ');
 return [[...HEADERS,...(comments?['Комментарий']:[])],...rows.map(r=>[
  '  '.repeat(r.depth)+plain(r.name),fmtNumber(r.percent)+'%',r.days==null?'':fmtNumber(r.days)+' дн.',
  fmtNumber(r.days,2),fmtDate(r.start),fmtDate(r.finish),...(comments?[plain(r.note)]:[])
 ])].map(row=>row.join('\t')).join('\n');
}
let excelScript;
function excel(){
 if(root.XLSX)return Promise.resolve(root.XLSX);
 if(!excelScript)excelScript=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
  script.integrity='sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT';
  script.crossOrigin='anonymous';
  script.onload=()=>resolve(root.XLSX);
  script.onerror=()=>{excelScript=null;script.remove();reject(Error('Модуль Excel не загрузился. Повторите попытку или вставьте таблицу.'));};
  document.head.append(script);
 });
 return excelScript;
}
function workbookRows(x,book,name){
 const sheet=book.Sheets[name];
 const range=x.utils.decode_range(sheet['!ref']||'A1');
 range.e.c=Math.min(range.e.c,range.s.c+79);
 const date1904=!!book.Workbook?.WBProps?.date1904;
 const depth=i=>sheet['!rows']?.[i+range.s.r]?.level;
 return parseRows(x.utils.sheet_to_json(sheet,{header:1,defval:'',blankrows:true,range}),{
  excelDate:n=>x.SSF.parse_date_code(n,{date1904}),
  percentCell:(i,c)=>c>=0&&/[%]/.test(sheet[x.utils.encode_cell({r:i+range.s.r,c:c+range.s.c})]?.z||''),
  outlineLevel:depth
 });
}
function modal(markup){
 const dialog=document.createElement('dialog');
 dialog.className='schedule-dialog';
 dialog.innerHTML=markup;
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);
 return dialog;
}
function addOption(select,allowed){
 select.querySelector('option[data-add-schedule]')?.remove();
 if(!allowed)return;
 const option=new Option('＋ Добавить график',ADD);
 option.dataset.addSchedule='';
 select.append(option);
}
async function canCreate(client){
 const result=await client.rpc('gpr_role',{p_schedule:''});
 return !result.error&&result.data==='owner';
}
function openCreate(client){
 const dialog=modal(`<form>
  <h2>Добавить график</h2>
  <label>Название <input name="title" maxlength="150" required placeholder="Наружные сети — Рахиль"></label>
  <label>Как начать <select name="mode">
   <option value="manual">С нуля</option><option value="file">Из Excel / CSV</option><option value="paste">Вставить таблицу из чата или Google Таблиц</option>
  </select></label>
  <div data-inputs hidden>
   <label data-file-wrap hidden>Файл <input name="file" type="file" accept=".xlsx,.xls,.csv,.tsv"></label>
   <label data-sheet-wrap hidden>Лист <select name="sheet"></select></label>
   <label data-paste-wrap hidden>Таблица <textarea name="paste" rows="6" placeholder="Наименование работ   Готовность   Начало   Окончание"></textarea></label>
   <p>Нужен столбец «Наименование работ». Для разделов укажите «Уровень» от 0. Сроки и готовность можно заполнить позже.</p>
   <button class="btn" type="button" data-preview>Проверить таблицу</button>
   <div data-result></div>
  </div>
  <p data-status role="status">График будет доступен владельцу после входа.</p>
  <div class="schedule-actions"><button class="btn" type="button" data-close>Отмена</button><button class="btn dark" data-create>Создать график</button></div>
 </form>`);
 const $=selector=>dialog.querySelector(selector);
 const form=$('form'),title=$('[name=title]'),mode=$('[name=mode]'),file=$('[name=file]'),sheet=$('[name=sheet]'),paste=$('[name=paste]');
 const status=$('[data-status]'),create=$('[data-create]'),preview=$('[data-preview]'),output=$('[data-result]');
 let verified=null,book=null,working=false;
 const setWorking=value=>{
  working=value;
  for(const field of [mode,title,file,sheet,paste,preview,$('[data-close]')])field.disabled=value;
  create.disabled=value||(mode.value!=='manual'&&!verified);
 };
 function invalidate(){
  verified=null;output.replaceChildren();setWorking(false);
 }
 mode.onchange=()=>{
  $('[data-inputs]').hidden=mode.value==='manual';
  $('[data-file-wrap]').hidden=mode.value!=='file';
  $('[data-paste-wrap]').hidden=mode.value!=='paste';
  $('[data-sheet-wrap]').hidden=mode.value!=='file'||!book;
  status.textContent='График будет доступен владельцу после входа.';
  invalidate();
 };
 file.onchange=()=>{book=null;$('[data-sheet-wrap]').hidden=true;invalidate();};
 paste.oninput=sheet.onchange=invalidate;
 function showPreview(rows){
  const summary=document.createElement('p');summary.textContent=`Строк в графике: ${rows.length}. В предпросмотре ${Math.min(rows.length,15)}.`;
  const table=document.createElement('table');
  for(const [i,row] of [['Наименование работ','Готовность','Начало','Окончание'],...rows.slice(0,15).map(r=>['  '.repeat(r.level)+r.name,fmtNumber(r.percent)+'%',fmtDate(r.start),fmtDate(r.finish)])].entries()){
   const tr=table.insertRow();
   for(const value of row){const cell=document.createElement(i===0?'th':'td');cell.textContent=value;tr.append(cell);}
  }
  output.replaceChildren(summary,table);
 }
 preview.onclick=async()=>{
  invalidate();setWorking(true);status.textContent='Читаю таблицу…';
  try{
   if(mode.value==='paste')verified=parseRows(readDelimited(paste.value));
   else{
    const selected=file.files[0];if(!selected)throw Error('Выберите файл.');
    if(selected.size>15*1024*1024)throw Error('Файл должен быть меньше 15 МБ.');
    if(/\.(csv|tsv)$/i.test(selected.name))verified=parseRows(readDelimited(await selected.text()));
    else{
     const x=await excel();
     if(!book){
      book=x.read(await selected.arrayBuffer(),{type:'array',cellDates:false,cellNF:true,cellStyles:true,sheetRows:2032});
      sheet.replaceChildren(...book.SheetNames.map(name=>new Option(name,name)));
      $('[data-sheet-wrap]').hidden=false;
     }
     verified=workbookRows(x,book,sheet.value);
    }
   }
   showPreview(verified);status.textContent='Проверьте строки перед созданием графика.';
  }catch(e){status.textContent=e.message;}finally{setWorking(false);}
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  if(working||create.disabled)return;
  const name=title.value.trim();if(!name){title.focus();return;}
  setWorking(true);status.textContent='Создаю график…';
  try{
   const result=await client.rpc('gpr_create_schedule',{p_title:name,p_rows:verified||[]});
   if(result.error)throw result.error;
   root.location.href='mockup.html?schedule='+encodeURIComponent(result.data);
  }catch(e){status.textContent=e.message;setWorking(false);}
 };
 dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();});
 $('[data-close]').onclick=()=>dialog.close();
 dialog.showModal();title.focus();
}
function openExport({title,selection,all,period,detailed,canExport=()=>true}){
 const xlsx=root.GPR_SCHEDULE_XLSX,fields=new Map(xlsx.fields.map(c=>[c.key,c.label]));
 const columns=[
  ['Работы',['num','percent','status','days']],
  ['Сроки',['start','finish','baseStart','baseFinish','shift']],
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
   <fieldset><legend>${label}</legend>${keys.map(key=>`
    <label class="schedule-export-check"><input type="checkbox" value="${key}" data-column ${xlsx.defaults.includes(key)?'checked':''}> <span>${fields.get(key)}</span></label>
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
const api={ADD,addOption,canCreate,openCreate,openExport,readDelimited,parseRows,treeExport,copyCells,workbookRows};
if(typeof module!=='undefined')module.exports=api;
else root.GPR_SCHEDULE_TOOLS=api;
})(typeof window==='undefined'?globalThis:window);
