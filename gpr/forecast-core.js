'use strict';
(function(root){
 const DAY=86400000;
 const dateAt=(date,offset)=>new Date(Date.parse(date+'T00:00:00Z')+offset*DAY);
 const format=date=>date.toISOString().slice(0,10);
 function positive(value,name,max,integer=false){
  const n=Number(String(value??'').trim().replace(',','.'));
  if(!Number.isFinite(n)||n<=0||n>max||(integer&&!Number.isInteger(n)))throw Error(name+' — допустимое значение от '+(integer?'1':'0 (не включая)')+' до '+max+'.');
  return n;
 }
 function calculate(input){
  const quantity=positive(input.quantity,'Общее количество',1000000),lot=positive(input.lot,'Объём одной позиции',1000000);
  const count=Math.ceil(quantity/lot-1e-10),flows=positive(input.flows,'Потоки',20,true);
  if(count<1||count>500)throw Error('Для одного сценария задайте от 1 до 500 позиций.');
  const rate=input.basis==='rate'?positive(input.rate,'Выработка потока за день',1000000):null;
  const duration=rate?Math.ceil(lot/rate-1e-10):positive(input.duration,'Длительность позиции',365,true);
  if(duration<1||duration>365)throw Error('Длительность позиции должна быть от 1 до 365 дней.');
  const gap=Number(input.gap);
  if(!Number.isInteger(gap)||gap<0||gap>365)throw Error('Интервал запуска должен быть от 0 до 365 дней.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(input.start)||!Number.isFinite(dateAt(input.start,0).getTime())||format(dateAt(input.start,0))!==input.start)throw Error('Укажите дату начала.');
  const limit=input.capacity===''||input.capacity==null?null:positive(input.capacity,'Лимит одновременно открытых фронтов',500,true);
  const stagger=Number(input.stagger??0);
  if(!Number.isInteger(stagger)||stagger<0||stagger>365)throw Error('Сдвиг между потоками должен быть от 0 до 365 дней.');
  const working=[],dateFor=i=>{
   if(i>36500)throw Error('Горизонт расчёта превышает 36 500 рабочих дней.');
   for(let offset=working.at(-1)?.offset+1||0;working.length<=i;offset++){
    const date=dateAt(input.start,offset),dow=date.getUTCDay();
    if(input.calendar!=='all'&&(dow===0||(input.calendar==='weekdays'&&dow===6)))continue;
    working.push({date:format(date),offset});
   }
   return working[i];
  };
  const perFlow=Array.from({length:Math.min(count,flows)},(_,i)=>Math.floor(count/flows)+(i<count%flows?1:0));
  const jobs=[],events=new Map();
  const event=(day,delta)=>events.set(day,(events.get(day)||0)+delta);
  let number=0;
  for(const [index,n] of perFlow.entries()){
   let next=index*stagger;
   for(let sequence=0;sequence<n;sequence++){
    number++;
    const amount=number===count?Number((quantity-lot*(count-1)).toPrecision(12)):lot;
    const days=rate?Math.max(1,Math.ceil(amount/rate-1e-10)):duration;
    const first=dateFor(next),last=dateFor(next+days-1);
    jobs.push({number,flow:index+1,sequence:sequence+1,amount,days,workStart:next,start:first,finish:last});
    event(first.offset,1);event(last.offset+1,-1);
    next+=input.transition==='finish'?days+gap:gap;
   }
  }
  let running=0,peak=0,overload=null;
  for(const [day,change] of [...events].sort((a,b)=>a[0]-b[0])){
   running+=change;peak=Math.max(peak,running);
   if(limit!==null&&running>limit&&overload===null)overload=day;
  }
  return {jobs,duration,working,dateFor,peak,limit,overload,
   lastStart:Math.max(...jobs.map(j=>j.start.offset)),
   finish:Math.max(...jobs.map(j=>j.finish.offset))};
 }
 function parseMatrix(matrix,fill=()=>false){
  for(const [r,row] of matrix.entries()){
   for(let c=1;c<row.length-1;c++){
    if(String(row[c]).trim()!=='1'||String(row[c+1]).trim()!=='2')continue;
    const days=[];
    while(days.length<365&&String(row[c+days.length]).trim()===String(days.length+1))days.push(days.length+1);
    // Name is the last populated heading to the left, usually in the row above a merged heading.
    let nameColumn=c-1;
    for(let i=c-1;i>=0;i--){
     if([row[i],matrix[r-1]?.[i]].some(v=>/наименован|работа|этап/i.test(String(v??'')))){nameColumn=i;break;}
    }
    const steps=[];
    for(let i=r+1;i<matrix.length;i++){
     const source=matrix[i]||[],name=String(source[nameColumn]??'').trim();
     if(!name||steps.length>=200)continue;
     const values=days.map((_,j)=>{
      const value=String(source[c+j]??'').trim();
      return (value&&value!=='0'?value:fill(i,c+j)?'●':'').slice(0,60);
     });
     if(values.some(Boolean))steps.push({name:name.slice(0,240),values});
    }
    if(steps.length)return {steps,days:days.length};
   }
  }
  throw Error('Не найдена раскладка. Нужен столбец «Наименование работ» и соседние столбцы с днями 1, 2, 3…');
 }
 root.GPR_FORECAST={calculate,parseMatrix,dateAt,format};
 if(typeof module!=='undefined')module.exports=root.GPR_FORECAST;
})(typeof window==='undefined'?globalThis:window);
