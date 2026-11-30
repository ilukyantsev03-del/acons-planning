'use strict';
(function(root){
const DAY=86400000;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=value=>value?Date.parse(String(value).slice(0,10)+'T00:00:00Z'):NaN;
const iso=value=>new Date(value).toISOString().slice(0,10);
const number=value=>value==null||String(value).trim()===''?null:
 Number.isFinite(Number(value))&&Number(value)>=0?Number(value):null;
const unit=value=>String(value||'').trim().toLowerCase().replace(/^(м|m)\^?([23])$/,(_,m,n)=>n==='2'?'м²':'м³');
const working=value=>new Date(value).getUTCDay()!==0;
function workingDays(from,to){
 if(!Number.isFinite(from+to)||from>to)return 0;
 const days=Math.round((to-from)/DAY)+1,sunday=(7-new Date(from).getUTCDay())%7;
 return days-Math.max(0,Math.ceil((days-sunday)/7));
}
function choices(rows){
 const options=new Map;
 for(const row of rows){
  if(row.summary||row.milestone||row.ms)continue;
  for(const key of ['direction','name','id']){
   if(!row[key])continue;
   const id=key+':'+row[key],label=key==='id'?['№ '+(row.num||row.reportNumber||''),row.name,row.context].filter(Boolean).join(' · '):row[key];
   if(!options.has(id))options.set(id,{id,key,label,rows:[]});
   options.get(id).rows.push(row);
  }
 }
 return [...options.values()].sort((a,b)=>a.label.localeCompare(b.label,'ru',{numeric:true}));
}
function calculate(rows,first,last){
 const a=day(first),b=day(last),units=new Set(rows.map(t=>unit(t.unit)).filter(Boolean));
 const result={plan:null,fact:null,unit:units.size===1?[...units][0]:'',mixed:units.size>1};
 if(!rows.length||!Number.isFinite(a+b)||a>b||result.mixed)return result;
 let plan=0,fact=0,planComplete=true,factComplete=true,hasVolume=false,hasFacts=false;
 for(const t of rows){
  const start=day(t.baseStart),finish=day(t.baseFinish),total=workingDays(start,finish);
  const volume=number(t.vol);
  hasVolume||=volume!=null&&!!unit(t.unit);
  if(!total)planComplete=false;
  else{
   const overlap=workingDays(Math.max(a,start),Math.min(b,finish));
   if(overlap&&(volume==null||!unit(t.unit)))planComplete=false;
   else if(overlap)plan+=volume*overlap/total;
  }
  const entries=new Map(Object.entries(t.facts||{}).filter(([d])=>d>=first&&d<=last));
  const currentStart=day(t.actualStart||t.start),finishInUse=day(t.actualFinish||t.finish);
  const from=Math.max(a,currentStart),to=Math.min(b,finishInUse);
  if(!Number.isFinite(currentStart+finishInUse)||currentStart>finishInUse)factComplete=false;
  hasFacts||=entries.size>0;
  if(entries.size&&!unit(t.unit))factComplete=false;
  for(const qty of entries.values()){
   const value=number(qty);
   if(value==null)factComplete=false;
   else fact+=value;
  }
  for(let d=from;d<=to&&factComplete;d+=DAY){
   if(working(d)&&number(entries.get(iso(d)))==null)factComplete=false;
  }
 }
 if(planComplete&&hasVolume)result.plan=plan;
 if(factComplete&&hasFacts)result.fact=fact;
 return result;
}
function metrics(automatic,manual={}){
 const plan=automatic.plan??number(manual.plan),fact=automatic.fact??number(manual.fact);
 return {...automatic,plan,fact,unit:automatic.unit||String(manual.unit||''),percent:plan>0&&fact!=null?100*fact/plan:null};
}
const fmt=value=>value==null?'—':value.toLocaleString('ru-RU',{maximumFractionDigits:2});
function table(model){
 const percent=model.percent==null?null:Math.round(model.percent);
 const level=percent==null?'':percent<=70?'low':percent<=95?'medium':'high';
 const value=(n,unit)=>n==null?'—':esc(fmt(n)+(unit?' '+unit:''));
 return `<table class="cut-volume-table" aria-label="Объёмы за период"><thead><tr><th scope="col">Работы</th><th scope="col">План</th><th scope="col">Факт</th><th scope="col">% выполнения</th></tr></thead><tbody><tr><th scope="row">${esc(model.label)}</th><td>${value(model.plan,model.unit)}</td><td>${value(model.fact,model.unit)}</td><td${level?` class="cut-volume-percent-${level}"`:''}>${percent==null?'—':percent.toLocaleString('ru-RU')+'%'}</td></tr></tbody></table>`;
}
async function recordId(key){
 const bytes=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
 return 'cut-volume-'+Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('');
}

class Panel{
 constructor(controller,mount){
  this.cut=controller;
  this.host=mount;
  this.host.innerHTML=`<label>Объёмы за период <select data-volume-choice aria-label="Работы для расчёта объёмов"></select></label>
   <div data-volume-content></div>`;
  this.select=this.host.querySelector('select');
  this.content=this.host.querySelector('[data-volume-content]');
  this.select.onchange=()=>{
   this.selection=this.select.value;
   try{root.localStorage?.setItem('gpr-cut-volume-choice:'+this.scope,this.selection);}catch{}
   this.render(this.rows);
  };
 }
 clear(){
  this.context=null;
  this.host.hidden=true;
 }
 render(rows){
  this.rows=rows;
  this.host.hidden=false;
  const {a,b}=this.cut.states,scope=this.cut.o.id(),options=choices(rows);
  if(scope!==this.scope){
   this.scope=scope;
   this.selection=scope==='combined-main'?'direction:Кладка':'';
   try{this.selection=root.localStorage?.getItem('gpr-cut-volume-choice:'+scope)??this.selection;}catch{}
  }
  const selected=options.find(o=>o.id===this.selection);
  const groups=[['direction','Виды работ'],['name','По наименованию'],['id','Отдельные работы']];
  const html='<option value="">Без объёмов в шапке</option>'+groups.map(([key,label])=>{
   const list=options.filter(o=>o.key===key);
   return list.length?`<optgroup label="${label}">${list.map(o=>`<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('')}</optgroup>`:'';
  }).join('');
  if(this.options!==html){this.select.innerHTML=html;this.options=html;}
  this.select.value=selected?.id||'';
  if(!selected){this.context=null;this.content.replaceChildren();return;}
  const ids=selected.rows.map(t=>t.id).sort(),automatic=calculate(selected.rows,a,b);
  const key=JSON.stringify([scope,a,b,this.cut.el('base').value,selected.id,ids]);
  if(this.context?.key===key){
   const c=this.context;
   if(JSON.stringify(c.automatic)!==JSON.stringify(automatic)){c.automatic=automatic;this.draw(c);}
   this.readIfNeeded(c);
   return;
  }
  const context={key,scope,a,b,ids,automatic,label:selected.label,record:null};
  this.context=context;
  this.draw(context);
  this.readIfNeeded(context);
 }
 model(){
  const c=this.context;
  if(!c||c.automatic.mixed)return null;
  const model={...metrics(c.automatic,c.record?.data),label:c.label,ids:c.ids};
  return model.plan==null&&model.fact==null?null:model;
 }
 readIfNeeded(c){
  if(!c.readStarted&&!c.automatic.mixed&&(c.automatic.plan==null||c.automatic.fact==null))this.read(c);
 }
 async read(c){
  c.readStarted=true;
  this.content.querySelector('[data-volume-status]').textContent='Загрузка объёмов…';
  try{
   c.id=await recordId(c.key);
   const rows=await this.cut.query(this.cut.o.client.from('gpr_items').select('data,version')
    .eq('schedule_id',c.scope).eq('kind','meta').eq('id',c.id));
   c.record=rows[0]||null;
   c.ready=true;
   if(this.context===c)this.draw(c);
  }catch(e){if(this.context===c)this.content.querySelector('[data-volume-status]').textContent='Не удалось загрузить объёмы. '+e.message;}
 }
 draw(c){
  if(c.automatic.mixed){
   this.content.innerHTML='<p>В выборке разные единицы объёма. Выберите работы с одной единицей измерения.</p>';
   return;
  }
  const model={...metrics(c.automatic,c.record?.data),label:c.label},canEdit=this.cut.o.canEdit();
  const pending=['plan','fact'].filter(key=>c.automatic[key]==null);
  const fields=pending.map(key=>`<label>${key==='plan'?'План':'Факт'} <input type="number" name="${key}" min="0" step="any" value="${esc(c.record?.data?.[key])}"></label>`).join('');
  this.content.innerHTML=table(model)+(pending.length?`<p class="cut-volume-note">${pending.map(key=>key==='plan'?'Для плана не хватает объёмов или базовых сроков.':'Для факта не хватает дневных записей.').join(' ')}</p>`:'')+
   (canEdit&&fields?`<form>${fields}${model.unit&&c.automatic.unit?'':`<label>Единица <input name="unit" value="${esc(model.unit)}" placeholder="Например, м³" maxlength="20"></label>`}<button class="btn" type="submit"${c.ready?'':' disabled'}>Сохранить объёмы</button></form>`:'')+
   '<p role="status" data-volume-status></p>';
  const form=this.content.querySelector('form');
  if(!form)return;
  form.oninput=()=>{
   const draft={...c.record?.data,...Object.fromEntries([...form.querySelectorAll('input')].map(input=>[input.name,input.value]))};
   this.content.querySelector('.cut-volume-table').outerHTML=table({...metrics(c.automatic,draft),label:c.label});
  };
  form.onsubmit=e=>{e.preventDefault();this.save(c,form);};
 }
 async save(c,form){
  const button=form.querySelector('button'),status=this.content.querySelector('[data-volume-status]');
  if(button.disabled||this.context!==c||this.cut.pending||!this.cut.o.canEdit()||this.cut.o.id()!==c.scope)return;
  const data={...c.record?.data,period:[c.a,c.b]};
  for(const key of ['plan','fact','unit']){
   const input=form.querySelector('input[name="'+key+'"]');
   if(input)data[key]=key==='unit'?unit(input.value):number(input.value);
  }
  button.disabled=true;
  try{
   const table=this.cut.o.client.from('gpr_items');
   const query=c.record?table.update({data}).eq('schedule_id',c.scope).eq('kind','meta').eq('id',c.id).eq('version',c.record.version):
    table.insert({schedule_id:c.scope,kind:'meta',id:c.id,data});
   const rows=await this.cut.query(query.select('data,version'));
   if(rows.length!==1)throw Error('Объёмы уже изменились. Нажмите «Сравнить» и повторите ввод.');
   c.record=rows[0];
   if(this.context===c){this.draw(c);this.content.querySelector('[data-volume-status]').textContent='Объёмы сохранены.';}
  }catch(e){status.textContent=e.message;button.disabled=false;}
 }
}
root.GPR_CUT_VOLUMES={Panel,choices,calculate,metrics,table};
if(typeof module!=='undefined')module.exports=root.GPR_CUT_VOLUMES;
})(typeof window!=='undefined'?window:globalThis);
