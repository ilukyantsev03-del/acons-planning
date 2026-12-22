'use strict';
(function(root){
class InlineEdits{
 constructor(host,{identify,read,save,render}){
  Object.assign(this,{host,identify,read,save,render});
  this.entries=new Map();
  this.running=null;
  this.needsRender=false;
  host.addEventListener('input',e=>{if(!e.target.hasAttribute?.('data-save-on-change'))this.queue(e.target);});
  host.addEventListener('change',e=>this.queue(e.target));
  host.addEventListener('focusout',()=>setTimeout(()=>this.refresh(),0));
  host.addEventListener('keydown',e=>{
   const field=this.identify(e.target);
   if(!field||e.target.tagName==='SELECT'||!['Enter','Escape'].includes(e.key))return;
   e.preventDefault();
   const key=this.key(field);
   if(e.key==='Escape'){
    const entry=this.entries.get(key);
    if(entry){clearTimeout(entry.timer);this.entries.delete(key);}
    const value=this.current?.key===key?this.current.value:this.read(field)??'';
    e.target.value=value;
    this.show(e.target);
   }else this.queue(e.target,true);
   e.target.blur();
  });
  root.addEventListener?.('beforeunload',e=>{
   if(this.entries.size||this.hasPending()){e.preventDefault();e.returnValue='';}
  });
 }
 key({id,field}){return JSON.stringify([id,field]);}
 hasPending(){return !!this.running||[...this.entries.values()].some(e=>!e.error);}
 queue(input,immediate=false){
  const field=this.identify(input);
  if(!field||input.disabled)return;
  const key=this.key(field),old=this.entries.get(key),value=input.value;
  if(old?.value===value&&!old.error&&!immediate)return;
  if(!old&&this.current?.key===key&&this.current.value===value)return;
  if(!old&&this.current?.key!==key&&String(this.read(field)??'')===value)return;
  clearTimeout(old?.timer);
  const entry={...field,key,value,ready:immediate,error:input.validity?.badInput?'Введите число.':null};
  this.entries.set(key,entry);
  this.show(input,entry);
  if(immediate)this.drain();
  else entry.timer=setTimeout(()=>{entry.ready=true;this.drain();},320);
 }
 async flush(){
  for(const entry of this.entries.values())if(!entry.error){clearTimeout(entry.timer);entry.ready=true;}
  await this.drain();
 }
 drain(){
  if(this.running)return this.running;
  this.running=Promise.resolve().then(async()=>{
   for(;;){
    const entry=[...this.entries.values()].find(e=>e.ready&&!e.error);
    if(!entry)break;
    this.current=entry;
    let saved=false;
    try{
     await this.save(entry,entry.value);
     saved=true;
     this.needsRender=true;
     if(this.entries.get(entry.key)===entry)this.entries.delete(entry.key);
    }catch(error){
     if(this.entries.get(entry.key)===entry)entry.error=error.message||'Не удалось сохранить';
    }finally{
     this.current=null;
     this.paint(saved?entry:null);
    }
   }
  }).finally(()=>{this.running=null;this.refresh();});
  return this.running;
 }
 refresh(){
  if(!this.needsRender||this.hasPending())return;
  const active=this.host.ownerDocument.activeElement;
  if(this.host.contains(active)&&this.identify(active))return;
  this.needsRender=false;
  this.render();
 }
 show(input,entry){
  const message=input.parentElement.querySelector('.inline-edit-error');
  if(entry?.error){
   const label=message||input.ownerDocument.createElement('small');
   label.className='inline-edit-error';
   label.setAttribute('role','alert');
   label.textContent=entry.error;
   if(!message)input.after(label);
   input.setAttribute('aria-invalid','true');
  }else{
   message?.remove();
   input.removeAttribute('aria-invalid');
  }
 }
 paint(saved){
  for(const input of this.host.querySelectorAll('input,select')){
   const field=this.identify(input);
   if(!field)continue;
   const entry=this.entries.get(this.key(field));
   if(entry&&input.value!==entry.value)input.value=entry.value;
   if(!entry&&field.id===saved?.id&&
      (field.field==='percent'&&saved.field==='status'||field.field==='status'&&saved.field==='percent')){
    input.value=this.read(field)??'';
   }
   this.show(input,entry);
  }
 }
}
root.GPR_INLINE_EDITS=InlineEdits;
if(typeof module!=='undefined')module.exports=InlineEdits;
})(typeof window!=='undefined'?window:globalThis);
