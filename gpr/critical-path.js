'use strict';
(function(root){
const epsilon=1e-7;
const finite=Number.isFinite;
const edgeKey=(from,to,p)=>JSON.stringify([from,to,p.type||'ОН',+p.lag||0]);

function analyse(tasks,{target='',deadline,gap,modelled=false}={}){
 const by=new Map(tasks.filter(t=>!t.summary&&finite(t.start)&&finite(t.finish)&&t.finish>=t.start).map(t=>[t.id,t]));
 const incoming=new Map([...by.keys()].map(id=>[id,[]])),outgoing=new Map([...by.keys()].map(id=>[id,[]]));
 let invalid=0;
 for(const t of by.values()){
  for(const p of t.preds||[]){
   const source=by.get(p.id);
   if(!source){invalid++;continue;}
   const slack=gap(source,t,p);
   if(!finite(slack)||slack < -epsilon){invalid++;continue;}
   const link={from:source.id,to:t.id,slack:Math.max(0,slack),key:edgeKey(source.id,t.id,p)};
   incoming.get(link.to).push(link);outgoing.get(link.from).push(link);
  }
 }
 const indegree=new Map([...incoming].map(([id,links])=>[id,links.length])),order=[...by.keys()].filter(id=>!indegree.get(id));
 for(let i=0;i<order.length;i++){
  for(const {to} of outgoing.get(order[i])){
   indegree.set(to,indegree.get(to)-1);
   if(!indegree.get(to))order.push(to);
  }
 }
 const milestone=by.get(target);
 const forecast=milestone?.finish??(by.size?Math.max(...[...by.values()].map(t=>t.finish)):null);
 const result={forecast,deadline:finite(deadline)?deadline:null,reserve:new Map(),critical:new Set(),links:new Set(),
  unchecked:[],invalid,cycle:order.length!==by.size};
 if(forecast===null||result.cycle){
  result.unchecked=tasks.filter(t=>!t.summary&&!t.complete&&!by.has(t.id));
  return result;
 }

 for(const id of order.slice().reverse()){
  const t=by.get(id),links=outgoing.get(id);
  const own=milestone?(id===milestone.id?0:Infinity):forecast-t.finish;
  const slack=Math.min(own,...links.map(link=>link.slack+(result.reserve.get(link.to)??Infinity)));
  if(finite(slack))result.reserve.set(id,slack);
  if(slack<=epsilon&&!t.complete&&(modelled||by.size===1||incoming.get(id).length||links.length))result.critical.add(id);
 }
 for(const id of result.critical)for(const link of outgoing.get(id)){
  if(link.slack<=epsilon&&result.critical.has(link.to))result.links.add(link.key);
 }
 result.unchecked=tasks.filter(t=>!t.summary&&!t.complete&&t.id!==target&&(
  !by.has(t.id)||(milestone?!result.reserve.has(t.id)&&t.start<=forecast:by.size>1&&!incoming.get(t.id).length&&!outgoing.get(t.id).length)));
 return result;
}

const dayString=n=>finite(n)?new Date(Math.floor(n)*86400000).toISOString().slice(0,10):'';
const printableDates=n=>dayString(n).slice(5).split('-').reverse().join('.');
function reserveLabel(value){
 if(!finite(value))return '—';
 return value<=epsilon?'0 дн.':value<1?'< 1 дн.':Math.round(value*10)/10+' дн.';
}

function mount(host,onChange,{stages=false,openTask}={}){
 host.innerHTML='<label class="critical-toggle"><input type="checkbox" checked> Критический путь</label>'+
  '<label class="critical-goal">Цель <select aria-label="Цель критического пути"></select></label>'+
  '<div class="critical-summary"></div><details class="critical-check"><summary></summary><ul></ul></details>';
 const toggle=host.querySelector('input'),select=host.querySelector('select'),summary=host.querySelector('.critical-summary'),
  check=host.querySelector('details'),items=check.querySelector('ul');
 let signature='';
 const active=()=>toggle.checked;
 const target=()=>select.value==='__stages__'?'':select.value;
 const stageMode=()=>stages&&select.value==='__stages__';
 toggle.onchange=select.onchange=onChange;

 function setTargets(tasks){
  const values=[['','Окончание графика'],...(stages?[['__stages__','По этапам']]:[]),
   ...tasks.filter(t=>t.milestone&&finite(t.finish)).map(t=>[t.id,t.name])];
  const next=JSON.stringify(values);
  if(next===signature)return;
  const old=select.value;
  select.replaceChildren(...values.map(([id,label])=>new Option(label,id)));
  select.value=values.some(([id])=>id===old)?old:'';
  signature=next;
 }
 function show(result,baseline=false){
  select.disabled=!active();
  summary.hidden=!active()||stageMode();
  check.hidden=!active()||stageMode()||(!result.unchecked.length&&!result.invalid&&!result.cycle);
  summary.replaceChildren();
  const pill=(label,value,cls)=>{
   const item=document.createElement('span');
   if(cls)item.className=cls;
   item.append(label+' ');
   const strong=document.createElement('strong');strong.textContent=value;item.append(strong);summary.append(item);
  };
  if(result.deadline!=null)pill(baseline?'Срок по базе':'Контрольный срок',printableDates(result.deadline));
  pill('Прогноз',printableDates(result.forecast)||'—');
  if(!check.hidden)pill('Расчёт по имеющимся связям','','critical-coverage');
  if(result.deadline!=null&&result.forecast!=null){
   const delta=Math.floor(result.forecast)-Math.floor(result.deadline);
   pill(delta>0?'Отставание':delta<0?'Резерв':'В срок',delta?Math.abs(delta)+' дн.':'',delta>0?'critical-delay':null);
  }
  check.querySelector('summary').textContent='Проверить связи'+(result.unchecked.length?' · '+result.unchecked.length:'');
  const messages=[];
  if(result.cycle)messages.push('Найдены циклические связи.');
  if(result.invalid)messages.push('Связи с отсутствующими сроками или противоречиями: '+result.invalid+'.');
  if(result.unchecked.length)messages.push(target()?'Проверьте, должны ли эти работы вести к выбранной вехе.':'Проверьте работы без связей или сроков.');
  const entries=[...messages,...result.unchecked.slice(0,30),...(result.unchecked.length>30?['Ещё '+(result.unchecked.length-30)+' работ']:[])];
  items.replaceChildren(...entries.map(entry=>{
   const item=document.createElement('li');
   if(typeof entry==='string'||!openTask)item.textContent=entry.name||entry;
   else{
    const button=document.createElement('button');button.type='button';button.className='critical-task-link';
    button.textContent=entry.name;
    button.onclick=()=>{check.open=false;openTask(entry.id);};
    item.append(button);
   }
   return item;
  }));
 }
 return {active,target,stageMode,setTargets,show,enable(){toggle.checked=true;},clear(){
  setTargets([]);items.replaceChildren();summary.replaceChildren();check.open=false;
 }};
}
const api={analyse,edgeKey,reserveLabel,mount};
if(typeof module!=='undefined')module.exports=api;
else root.GPR_CRITICAL_PATH=api;
})(typeof window==='undefined'?globalThis:window);
