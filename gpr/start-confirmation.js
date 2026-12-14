'use strict';
(function(root){
const clock=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'});
const today=()=>clock.format(new Date());
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const format=day=>day.split('-').reverse().join('.');
function needed(task,start,day,status,progress){
 return !!task&&!task.summary&&!task.ms&&!task.finishOnly&&!task.actualStart&&!task.actualFinish&&!task.closed&&
  status==='pending'&&!(progress>0)&&validDate(start)&&start<=day&&
  !(task.startConfirmation?.day===day&&task.startConfirmation.start===start)&&
  !(Number(task.open)>0||Object.entries(task.facts||{}).some(([date,value])=>date<=day&&Number(value)>0));
}
function button(task,editable,esc){
 return editable
  ?`<button type="button" class="start-reminder" data-confirm-start="${esc(task.id)}" aria-haspopup="dialog" aria-label="Уточнить старт: ${esc(task.name)}">Уточнить старт</button>`
  :'<span class="start-reminder">Уточнить старт</span>';
}
function apply(task,action,value,start,day){
 if(action==='pending'){
  task.status='not_started';
  task.startConfirmation={day,start};
  return;
 }
 if(!validDate(value)||value<'1900-01-01'||value>'2200-12-31')throw Error('Укажите корректную дату.');
 if(action==='actual'){
  if(value>day)throw Error('Фактическое начало не может быть позже сегодняшней даты.');
  task.actualStart=value;
  task.status='in_progress';
 }else if(action==='plan'){
  if(value===start)throw Error('Выберите новую дату начала.');
 }else throw Error('Выберите действие.');
 delete task.startConfirmation;
}
function bind(host,{read,save}){
 const dialog=host.ownerDocument.createElement('dialog');
 dialog.className='start-confirmation-dialog';
 dialog.setAttribute('aria-labelledby','startConfirmationTitle');
 dialog.innerHTML=`
  <form>
   <button class="start-confirmation-close" type="button" aria-label="Закрыть">×</button>
   <h2 id="startConfirmationTitle">Уточнить старт</h2>
   <p class="start-confirmation-summary"></p>
   <div class="start-confirmation-actions">
    <button type="button" data-action="actual">Указать фактическое начало</button>
    <button type="button" data-action="pending">Подтвердить: ещё не начали</button>
    <button type="button" data-action="plan">Перенести плановый старт</button>
   </div>
   <div class="start-confirmation-fields" hidden>
    <label><span></span><input type="date" min="1900-01-01"></label>
    <button type="submit">Сохранить</button>
   </div>
   <p class="start-confirmation-error" role="alert" hidden></p>
  </form>`;
 host.after(dialog);
 const form=dialog.querySelector('form'),summary=form.querySelector('.start-confirmation-summary'),
  actions=form.querySelector('.start-confirmation-actions'),fields=form.querySelector('.start-confirmation-fields'),
  label=fields.querySelector('span'),input=fields.querySelector('input'),error=form.querySelector('[role=alert]');
 let selected,action,trigger,saving=false;
 function message(value=''){error.textContent=value;error.hidden=!value;}
 async function submit(){
  if(saving||!action)return;
  message();saving=true;form.setAttribute('aria-busy','true');
  try{await save(selected,action,input.value);dialog.close();}
  catch(e){message(e.message||'Не удалось сохранить.');}
  finally{saving=false;form.removeAttribute('aria-busy');}
 }
 host.addEventListener('click',event=>{
  const target=event.target.closest('[data-confirm-start]');
  if(!target)return;
  const item=read(target.dataset.confirmStart);
  if(!item)return;
  trigger=target;selected=item;action='';
  summary.textContent=item.name+' · Плановое начало '+format(item.start);
  fields.hidden=true;input.required=false;message();
  dialog.showModal();
  actions.querySelector('button').focus();
 });
 actions.addEventListener('click',event=>{
  const target=event.target.closest('[data-action]');
  if(!target||saving)return;
  action=target.dataset.action;
  if(action==='pending'){
   fields.hidden=true;input.required=false;
   submit();return;
  }
  const actual=action==='actual';
  label.textContent=actual?'Фактическое начало':'Новое плановое начало';
  input.max=actual?today():'2200-12-31';
  input.value=actual?today():'';
  input.required=true;fields.hidden=false;message();input.focus();
 });
 form.addEventListener('submit',event=>{event.preventDefault();submit();});
 form.querySelector('.start-confirmation-close').onclick=()=>{if(!saving)dialog.close();};
 dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
 dialog.addEventListener('close',()=>{if(trigger?.isConnected)trigger.focus();});
}
root.GPR_START_CONFIRMATION={apply,bind,button,needed,today};
if(typeof module!=='undefined')module.exports=root.GPR_START_CONFIRMATION;
})(typeof window!=='undefined'?window:globalThis);
