'use strict';
(function(root){
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),cache=new WeakMap,fold=s=>String(s??'').toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/[№#]/g,' ').trim();
function catalog(tasks){if(cache.has(tasks))return cache.get(tasks);const by=new Map(tasks.map(t=>[t.id,t])),numbers=new Map(root.GPR_REPORT.dependencyRows(tasks,tasks).map(t=>[t.id,t.reportNumber])),children=new Map;for(const [index,t] of tasks.entries()){const k=t.parent||null;if(!children.has(k))children.set(k,[]);children.get(k).push({t,index});}for(const xs of children.values())xs.sort((a,b)=>(+a.t.order||0)-(+b.t.order||0)||a.index-b.index);const result=[],visited=new Set;
 function walk(id){for(const {t}of children.get(id)||[]){if(visited.has(t.id))continue;visited.add(t.id);if(!t.summary){const path=[],seen=new Set;for(let p=by.get(t.parent);p&&!seen.has(p.id);p=by.get(p.parent)){seen.add(p.id);if(p.parent)path.unshift(p.name);}const number=numbers.get(t.id)||'',section=[path.join(' / '),t.context,t.zone,t.building,t.block,t.floor!=null?'Этаж '+t.floor:'',t.contractor].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(' · '),label='№ '+number+' · '+t.name+(section?' — '+section:'');result.push({id:t.id,number,name:t.name,section,label,search:fold(number+' '+t.name+' '+section)});}walk(t.id);}}
 walk(null);for(const t of tasks)if(!visited.has(t.id))walk(t.parent||null);const out={rows:result,numbers};cache.set(tasks,out);return out;}
function workNumbers(query){
 const parts=String(query??'').split(';').map(part=>part.trim()).filter(Boolean);
 const numbers=parts.map(part=>part.match(/^(?:[№#]\s*)?(\d+(?:[.-]\d+)*)$/)?.[1]);
 return numbers.length&&numbers.every(Boolean)?new Set(numbers):null;
}
function workSearch(query,getNumbers,texts){
 const raw=String(query??'').trim();
 if(!raw)return ()=>true;
 const wanted=workNumbers(raw);
 if(wanted){
  const numbers=getNumbers();
  return t=>!t.summary&&wanted.has(String(numbers.get(t.id)??t.num??'').trim());
 }
 const term=fold(raw);
 return t=>texts(t).some(value=>fold(value).includes(term));
}
function matches(row,q){return fold(q).split(/\s+/).filter(Boolean).every(word=>row.search.includes(word));}
function options(tasks,exclude,selected,q=''){const rows=catalog(tasks).rows.filter(t=>t.id!==exclude),number=fold(q),wanted=workNumbers(q),exact=rows.filter(t=>wanted?.has(String(t.number))),found=wanted&&q.includes(';')?exact:exact.concat(rows.filter(t=>!exact.includes(t)&&matches(t,q))),chosen=rows.find(t=>t.id===selected);let html='';if(!exact.length&&chosen&&!found.some(t=>t.id===selected))html='<optgroup label="Текущая связь">'+item(chosen)+'</optgroup>';let section=null;for(const row of found){if(row.section!==section){if(section!==null)html+='</optgroup>';section=row.section;html+='<optgroup label="'+esc(section||'Работы')+'">';}html+=item(row);}if(section!==null)html+='</optgroup>';if(exact.length&&chosen&&!found.some(t=>t.id===selected))html+='<optgroup label="Текущая связь">'+item(chosen)+'</optgroup>';if(selected&&!chosen)html='<optgroup label="Текущая связь"><option value="'+esc(selected)+'" selected>Работа отсутствует в графике</option></optgroup>'+html;if(!selected)html=(number?'':'<option value="" selected disabled>Выберите предшественника</option>')+html+(number?'<option value="" selected disabled>Выберите предшественника</option>':'');if(!found.length)html+='<option disabled>Ничего не найдено</option>';return {html,count:found.length,first:found[0]?.id};function item(t){return '<option value="'+esc(t.id)+'" title="'+esc(t.label)+'" '+(t.id===selected?'selected':'')+'>'+esc(t.label)+'</option>';}}
function bind(host,tasks,exclude,onChange){
 if(!host)return;
 for(const row of host.matches('[data-pred]')?[host]:host.querySelectorAll('[data-pred]')){
  const input=row.querySelector('.predSearch'),select=row.querySelector('.predId'),count=row.querySelector('.pred-search-count');
  if(!input||!select)continue;
  input.autocomplete='off';
  let first;
  function refreshOptions(){
   const chosen=select.value,query=input.value.trim(),result=options(tasks,exclude,chosen,query);
   first=result.first;
   select.innerHTML=result.html;
   select.value=chosen;
   if(query)select.size=Math.min(7,Math.max(2,result.count+1));
   else select.removeAttribute('size');
   select.scrollTop=0;
   count.textContent=query?'Найдено: '+result.count:'По порядку графика · номер, работа и раздел';
  }
  function choose(){
   if(!select.value)return;
   if(input.value){
    input.value='';
    refreshOptions();
   }
   select.focus({preventScroll:true});
   onChange();
  }
  input.oninput=refreshOptions;
  input.onkeydown=e=>{
   if(!input.value.trim())return;
   if(e.key==='Escape'){
    e.preventDefault();
    e.stopPropagation();
    input.value='';
    refreshOptions();
   }
   if(e.key!=='Enter')return;
   e.preventDefault();
   if(first){
    select.value=first;
    choose();
   }
  };
  select.onchange=choose;
  row.querySelectorAll('.predType,.pType').forEach(field=>{field.onchange=onChange;});
  row.querySelectorAll('.predLag,.pLag').forEach(field=>{field.oninput=onChange;});
 }
}
root.GPR_TASK_PICKER={catalog,workNumbers,workSearch,matches,options,bind};if(typeof module!=='undefined')module.exports=root.GPR_TASK_PICKER;
})(typeof window!=='undefined'?window:globalThis);

