'use strict';
(function(root){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const maxBatch=500;
 const undoLimit=20;
 function sameData(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(key=>Object.hasOwn(b,key)&&sameData(a[key],b[key]));
 }
 function mount(o){
  const button=document.createElement('button');
  button.className='btn';button.type='button';button.textContent='Выбрать работы';button.hidden=true;
  const actions=document.createElement('span');
  actions.className='batch-actions';
  actions.innerHTML='<button class="btn" type="button" data-all>Выбрать видимые</button> <button class="btn" type="button" data-delete></button>';
  const undo=document.createElement('button');
  undo.type='button';undo.className='btn';undo.textContent='↶ Отменить';undo.hidden=true;
  undo.dataset.undoLast='';undo.setAttribute('aria-label','Отменить последнее действие');
  const stackBySchedule=new Map();
  let undoPending=false;
  const stack=()=>stackBySchedule.get(o.id())||[];
  function syncUndo(){
   const entries=stack(),step=entries.at(-1);
   undo.hidden=!o.canSelect();
   undo.disabled=undoPending||!step;
   undo.title=step?'Отменить последнее действие · '+step.label:'Нет действий для отмены';
  }
  function record(label,apply,schedule=o.id()){
   if(!schedule)return;
   const entries=stackBySchedule.get(schedule)||[];
   entries.push({label,apply});
   if(entries.length>undoLimit)entries.shift();
   stackBySchedule.set(schedule,entries);
   syncUndo();
  }
  undo.onclick=async()=>{
   if(undoPending||!o.canSelect()||o.blocked?.())return;
   const schedule=o.id();
   undoPending=true;syncUndo();
   try{
    await o.flush();
    if(schedule!==o.id()||!o.canEdit()||o.blocked?.())return;
    const entries=stack(),step=entries.at(-1);
    if(!step)return;
    const message=await step.apply();
    const index=entries.indexOf(step);
    if(index>=0)entries.splice(index,1);
    o.notice?.(message||'Действие отменено');
   }catch(e){(o.notice||alert)(e.message||String(e));}
   finally{undoPending=false;syncUndo();}
  };
  actions.hidden=true;o.mount.append(button,actions,undo);
  const all=actions.querySelector('[data-all]'),remove=actions.querySelector('[data-delete]');
  let manualSelect=false,saving=false,scope='',query='',hideSearchSelection=false,selecting=false,chosen=new Set();
  const inputs=()=>[...o.host.querySelectorAll('[data-batch-task]')];
  function sync(){
   const key=o.id();
   if(key!==scope){scope=key;manualSelect=false;query='';hideSearchSelection=false;chosen.clear();}
   const checkboxes=inputs();
   button.hidden=!o.canSelect();
   const search=String(o.search?.()??'').trim();
   if(search!==query){query=search;hideSearchSelection=false;}
   if(button.hidden){manualSelect=false;chosen.clear();}
   selecting=!button.hidden&&(manualSelect||!!(query&&checkboxes.length&&!hideSearchSelection));
   o.host.classList.toggle('batch-selecting',selecting);
   const visible=new Set(checkboxes.map(el=>el.dataset.batchTask));
   for(const id of chosen)if(!visible.has(id))chosen.delete(id);
   for(const el of checkboxes){el.hidden=!selecting;el.checked=chosen.has(el.dataset.batchTask);el.disabled=saving;}
   actions.hidden=!selecting;
   button.textContent=selecting?'Скрыть выбор':'Выбрать работы';
   button.disabled=saving;all.disabled=saving||!checkboxes.length;
   all.textContent=visible.size&&visible.size===chosen.size?'Снять выбор':'Выбрать видимые';
   remove.disabled=saving||!chosen.size||chosen.size>maxBatch;
   remove.textContent='Удалить выбранные ('+chosen.size+')';
   remove.title=chosen.size>maxBatch?'За один раз можно удалить до 500 работ':'';
   syncUndo();
  }
  button.onclick=()=>{manualSelect=!selecting;hideSearchSelection=selecting;chosen.clear();sync();};
  all.onclick=()=>{chosen=chosen.size===inputs().length?new Set():new Set(inputs().map(el=>el.dataset.batchTask));sync();};
  o.host.addEventListener('change',e=>{
   const id=e.target.dataset.batchTask;if(!id||!selecting)return;
   if(e.target.checked)chosen.add(id);else chosen.delete(id);sync();
  });
  remove.onclick=async()=>{
   if(saving||!o.canSelect()||!chosen.size||chosen.size>maxBatch||o.blocked?.())return;
   const ids=[...chosen];
   const names=inputs().filter(box=>chosen.has(box.dataset.batchTask)).slice(0,5)
    .map(box=>box.getAttribute('aria-label').replace(/^Выбрать /,''));
   const rest=ids.length>names.length?'\n… и ещё '+(ids.length-names.length):'';
   if(!confirm('Удалить выбранные работы ('+ids.length+')?\n\n'+names.join('\n')+rest+
    '\n\nСвязи с ними будут сняты. Работы останутся в истории.'))return;
   saving=true;sync();
   try{await deleteTasks(ids);chosen.clear();manualSelect=false;}
   catch(e){alert(e.message||String(e));}
   finally{saving=false;sync();}
  };
  function deleteTasks(ids){
   const schedule=o.id();
   return run('delete',ids,()=>record('Удаление работ ('+ids.length+')',async()=>{
    const result=await run('restore',ids);
    return 'Восстановлено работ: '+result.count+
     (result.missingLinks?' · отсутствующих связей: '+result.missingLinks:'');
   },schedule));
  }
  async function run(action,ids,onSaved){
   const schedule=o.id();
   await o.flush();
   if(o.id()!==schedule||!o.canEdit()||o.blocked?.())throw Error('График изменился или редактирование недоступно.');
   const payload=Object.fromEntries(ids.map(id=>[id,action==='delete'?o.version(id):true]));
   const result=await o.client.rpc('gpr_task_batch',{p_schedule:schedule,p_action:action,p_tasks:payload});
   if(result.error)throw result.error;
   onSaved?.();
   if(o.id()===schedule)try{await o.refresh();}catch(e){
    alert('Операция сохранена. Обновите страницу для получения текущих данных. '+(e.message||e));
   }
   return result.data;
  }
  async function archive(onlyId){
   if(!o.canEdit()||o.blocked?.())return;
   const schedule=o.id(),dialog=document.createElement('dialog');
   dialog.className='cut-edit-dialog batch-archive';
   dialog.innerHTML='<h2>Удалённые работы</h2><p data-note role="status">Загружаю историю…</p><div data-list></div><div class="batch-actions"><button type="button" class="btn" data-pick disabled>Выбрать видимые</button> <button type="button" class="btn dark" data-restore disabled>Восстановить</button> <button type="button" class="btn" data-close>Закрыть</button></div>';
   const note=dialog.querySelector('[data-note]'),list=dialog.querySelector('[data-list]'),restore=dialog.querySelector('[data-restore]'),pick=dialog.querySelector('[data-pick]'),close=dialog.querySelector('[data-close]');
   close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
   const rows=new Map();
   try{
    for(let start=0;;start+=500){
     let q=o.client.from('gpr_history').select('id,item_id,old_data,changed_at').eq('schedule_id',schedule).eq('kind','task').eq('action','DELETE');
     if(onlyId)q=q.eq('item_id',onlyId);
     const r=await q.order('changed_at',{ascending:false}).order('id',{ascending:false}).range(start,start+499);
     if(r.error)throw r.error;
     for(const row of r.data)if(!rows.has(row.item_id)&&row.old_data&&!row.old_data.summary&&o.version(row.item_id)==null)rows.set(row.item_id,row);
     if(r.data.length<500||onlyId)break;
    }
    if(!dialog.open)return;
    const date=new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Moscow'});
    note.textContent=rows.size?'Можно вернуть до 500 работ за раз. Даты и факты берутся из записи перед удалением.':'Нет удалённых работ для восстановления.';
    list.innerHTML=[...rows.values()].map(({item_id,old_data:t,changed_at})=>
     `<label><input type="checkbox" value="${esc(item_id)}"${onlyId?' checked':''}>
       <span>${esc([t.num?'№ '+t.num:'',t.name].filter(Boolean).join(' · '))}<small>${esc([t.building,t.block?'Блок '+t.block:'',t.floor?'Этаж '+t.floor:'',t.section,date.format(new Date(changed_at))].filter(Boolean).join(' · '))}</small></span></label>`
    ).join('');
   }catch(e){if(dialog.open)note.textContent=e.message||String(e);return;}
   const boxes=[...list.querySelectorAll('input')];
   const state=()=>{
    const count=boxes.filter(b=>b.checked).length;
    restore.disabled=count===0||count>maxBatch;pick.disabled=!boxes.length;
    restore.textContent='Восстановить ('+count+')';
    pick.textContent=count===boxes.length?'Снять выбор':'Выбрать видимые';
   };
   list.onchange=state;pick.onclick=()=>{const check=boxes.some(b=>!b.checked);boxes.forEach(b=>b.checked=check);state();};
   restore.onclick=async()=>{
    const ids=boxes.filter(b=>b.checked).map(b=>b.value);
    if(!ids.length||ids.length>maxBatch||o.id()!==schedule)return;
    if(!confirm('Восстановить выбранные работы ('+ids.length+') в текущем графике?'))return;
    restore.disabled=pick.disabled=close.disabled=true;list.inert=true;
    try{
     const result=await run('restore',ids);
     dialog.close();
     alert('Восстановлено работ: '+result.count+'. Возвращено связей с последующими работами: '+result.successorLinks+
      (result.missingLinks?'. Пропущено связей с отсутствующими предшественниками: '+result.missingLinks:'')+'.');
    }catch(e){note.textContent=e.message||String(e);list.inert=false;close.disabled=false;state();}
   };
   state();
  }
  new MutationObserver(sync).observe(o.host,{childList:true});
  return {sync,archive,record,deleteTasks,clearHistory(){stackBySchedule.clear();syncUndo();}};
 }
 function number(t,n,allowed){
  return `<span data-batch-number>${esc(n)}</span>${allowed&&!t.summary?`<input type="checkbox" hidden data-batch-task="${esc(t.id)}" aria-label="Выбрать № ${esc(n)} ${esc(t.name)}">`:''}`;
 }
 root.GPR_TASK_BATCH={mount,number,sameData};
})(window);
