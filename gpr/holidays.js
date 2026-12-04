'use strict';
(function(root){
 const recurring=[
  ['01-01','01-06','Новогодние каникулы'],
  ['01-07','01-07','Рождество Христово'],
  ['01-08','01-08','Новогодние каникулы'],
  ['02-23','02-23','День защитника Отечества'],
  ['03-08','03-08','Международный женский день'],
  ['05-01','05-01','Праздник Весны и Труда'],
  ['05-09','05-09','День Победы'],
  ['06-12','06-12','День России'],
  ['11-04','11-04','День народного единства']
 ];
 // Federal calendar for a five-day week. Routine weekends are displayed by the Gantt separately.
 const calendars={
  2026:{url:'https://www.consultant.ru/law/ref/calendar/proizvodstvennye/2026/',moved:['01-09','03-09','05-11','12-31']},
  2027:{url:'https://www.consultant.ru/document/cons_doc_LAW_533406/39e561526d2556dcfa45bd7ca88ee250ade5f385/',moved:['02-22','05-03','05-10','06-14','11-05','12-31']}
 };
 function inPeriod(start,end){
  return Object.entries(calendars).flatMap(([year,{moved}])=>
   [...recurring,...moved.map(date=>[date,date,'Перенесённый выходной'])].map(([from,to,name])=>
    ({from:year+'-'+from,to:year+'-'+to,name}))
  ).filter(d=>d.to>=start&&d.from<=end).map(d=>({
   ...d,from:d.from<start?start:d.from,to:d.to>end?end:d.to
  })).sort((a,b)=>a.from.localeCompare(b.from));
 }
 const display=date=>date.split('-').reverse().join('.');
 function mount(anchor,getPeriod){
  const doc=anchor.ownerDocument,details=doc.createElement('details');
  details.className='holiday-reference';
  details.innerHTML='<summary>Праздничные выходные</summary><section class="holiday-panel" aria-label="Праздничные выходные в периоде"><div class="holiday-heading"><strong>Праздничные выходные в периоде</strong><button type="button" aria-label="Закрыть справку">×</button></div><p>Федеральный производственный календарь РФ · пятидневка</p><div class="holiday-dates"></div><div class="holiday-sources"></div><p>Справка не влияет на сроки работ.</p></section>';
  anchor.after(details);
  const panel=details.querySelector('section'),host=details.querySelector('.holiday-dates'),sources=details.querySelector('.holiday-sources');
  const summary=details.querySelector('summary');
  const close=()=>{details.open=false;summary.focus();};
  let previous='';
  function update(){
   if(!details.open)return;
   const [start,end]=getPeriod()||[];
   const signature=JSON.stringify([start,end]);
   if(signature!==previous){
    previous=signature;
    host.replaceChildren();sources.replaceChildren();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||start>end){
     host.textContent='Укажите период графика.';
    }else{
     const rows=inPeriod(start,end);
     if(rows.length){
      const list=doc.createElement('dl');
      for(const row of rows){
       const dt=doc.createElement('dt'),dd=doc.createElement('dd');
       dt.textContent=row.from===row.to?display(row.from):display(row.from)+' — '+display(row.to);
       dd.textContent=row.name;list.append(dt,dd);
      }
      host.append(list);
     }else host.textContent=+start.slice(0,4)>=2026&&+end.slice(0,4)<=2027?'В этом периоде праздничных выходных нет.':'Для выбранного периода справочник не содержит дат.';
     for(const [year,calendar] of Object.entries(calendars)){
      if(year<start.slice(0,4)||year>end.slice(0,4))continue;
      const link=doc.createElement('a');link.href=calendar.url;link.target='_blank';link.rel='noopener';
      link.textContent='Календарь '+year;sources.append(link);
     }
     if(rows.length&&(+start.slice(0,4)<2026||+end.slice(0,4)>2027)){
      const coverage=doc.createElement('p');coverage.textContent='Справочные данные доступны за 2026 и 2027 годы.';host.append(coverage);
     }
    }
   }
   panel.style.setProperty('--holiday-offset','0px');
   const bounds=panel.getBoundingClientRect(),width=doc.documentElement.clientWidth;
   const shift=Math.min(0,width-8-bounds.right)+Math.max(0,8-bounds.left);
   panel.style.setProperty('--holiday-offset',shift+'px');
  }
  details.querySelector('button').onclick=close;
  details.ontoggle=update;
  details.addEventListener('keydown',e=>{if(e.key==='Escape'&&details.open){e.preventDefault();close();}});
  doc.addEventListener('pointerdown',e=>{if(details.open&&!details.contains(e.target))details.open=false;});
  doc.defaultView.addEventListener('resize',update);
  return {update};
 }
 root.GPR_HOLIDAYS={inPeriod,mount};
 if(typeof module!=='undefined')module.exports=root.GPR_HOLIDAYS;
})(typeof window==='undefined'?globalThis:window);
