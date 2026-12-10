'use strict';
(function(root){
const DAY=86400000;
const SHORT_DATE='dd.mm.yy';
const CALENDAR_DATE='dd.mm';
const fields=[
 ['num','№',8],['name','Работа / раздел',50],['percent','Готово',11,'0.##%'],
 ['status','Статус',20],['days','Дней',9,'0'],['start','Тек. начало',15,SHORT_DATE],
 ['finish','Тек. окончание',17,SHORT_DATE],['baseStart','Баз. начало',15,SHORT_DATE],
 ['baseFinish','Баз. окончание',17,SHORT_DATE],
 ['actualStart','Факт. начало',15,SHORT_DATE],['actualFinish','Факт. окончание',17,SHORT_DATE],['shift','Сдвиг',11,'+0" дн.";-0" дн.";0" дн."'],
 ['contractor','Подрядчик',25],['resource','Ресурс',25],['note','Комментарий',48]
].map(([key,label,width,format])=>({key,label,width,format}));
const defaults=['num','name','percent','status','days','start','finish','shift'];
const dateKeys=new Set(['start','finish','baseStart','baseFinish','actualStart','actualFinish']);
const statusOptions=['Не начато','В работе','Приостановлено','Завершено'];
const statusColors={
 done:['E4F2EB','226348','7798B3'],
 running:['FFF2D6','795719','496D92'],
 paused:['F8E8E8','933D45','A77480'],
 pending:['EAF0F5','536879','9AADC0']
};
const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?Date.parse(value+'T00:00:00Z'):NaN;
const date=n=>new Date(n);
const excelDate=value=>{const time=day(typeof value==='string'?value.slice(0,10):value);return Number.isFinite(time)?date(time):null;};
const fill=color=>({type:'pattern',pattern:'solid',fgColor:{argb:'FF'+color}});
const edge=color=>({style:'thin',color:{argb:'FF'+color}});
const ddmm=n=>date(n).toISOString().slice(5,10).split('-').reverse().join('.');
function calendar(rows,period){
 let from=day(period?.start),to=day(period?.finish);
 if(!(from<=to)){
  from=Infinity;to=-Infinity;
  for(const row of rows){
   const start=day(row.start),finish=day(row.finish);
   if(Number.isFinite(start))from=Math.min(from,start);
   if(Number.isFinite(finish))to=Math.max(to,finish);
  }
  if(!(from<=to))return [];
 }
 const days=(to-from)/DAY+1;
 const scale=days<=120?1:days<=730?7:0;
 const monthStep=days<=3650?1:days<=10950?3:12;
 const columns=[];
 for(let start=from;start<=to;){
  const next=scale?start+scale*DAY:Date.UTC(date(start).getUTCFullYear(),date(start).getUTCMonth()+monthStep,1);
  columns.push({start,finish:Math.min(to,next-DAY),scale,sunday:scale===1&&date(start).getUTCDay()===0});
  start=next;
 }
 return columns;
}
const minutes=s=>{const [h,m]=String(s).split(':').map(Number);return h*60+m;};
function dayRule(task,settings,keepPlanOnActual){
 if(task.summary||task.actualFinish&&!keepPlanOnActual)return null;
 if(task.ms)return {subtract:0};
 const cal=settings.calendars?.[task.calendar||settings.defaultCalendar];
 if(!cal||cal.exceptions?.length)return null;
 const week=Array.from({length:7},(_,i)=>cal.days?.[i+1]||[]);
 const work=week.find(ranges=>ranges.length);
 if(!work)return null;
 const subtract=settings.inclusiveDuration?1:0;
 const pattern=JSON.stringify(work);
 if(week.every(ranges=>JSON.stringify(ranges)===pattern)&&pattern==='[["00:00","24:00"]]'&&settings.minutesPerDay===1440)return {subtract};
 const total=work.reduce((sum,[a,b])=>sum+minutes(b)-minutes(a),0);
 if(total!==settings.minutesPerDay||total<=0||week.some(ranges=>ranges.length&&JSON.stringify(ranges)!==pattern))return null;
 if(minutes(String(task.start||'').slice(11,16))!==minutes(work[0][0]))return null;
 return {subtract,weekend:week.map(ranges=>ranges.length?'0':'1').join(''),endOffset:minutes(work.at(-1)[1])===1440?1:0};
}
function verifiedRule(row){
 const rule=row.finishRule,start=day(row.start),finish=day(row.finish);
 if(row.group||!rule||!Number.isInteger(row.days)||row.days<0||!Number.isFinite(start+finish))return null;
 const count=Math.max(0,row.days-rule.subtract);
 if(!rule.weekend||count===0)return start+count*DAY===finish?rule:null;
 const elapsed=(finish-start)/DAY-rule.endOffset;
 if(elapsed<0||elapsed>20000)return null;
 let workdays=0;
 for(let i=0;i<=elapsed;i++){
  const weekday=(date(start+i*DAY).getUTCDay()+6)%7;
  if(rule.weekend[weekday]==='0')workdays++;
  if(i===elapsed)return rule.weekend[weekday]==='0'&&workdays===count?rule:null;
 }
 return null;
}
function finishFormula(start,duration,rule){
 const days=`MAX(0,${duration}-${rule.subtract})`;
 let end=`${start}+${days}`;
 if(rule.weekend){
  const count=[...rule.weekend].filter(d=>d==='0').length;
  const offsets=Array.from({length:7},(_,weekday)=>
   Array.from({length:7},(_,offset)=>offset).filter(offset=>rule.weekend[(weekday+offset)%7]==='0').join(',')).join(';');
  const weeks=`INT((${days}-1)/${count})`;
  const offset=`INDEX({${offsets}},WEEKDAY(${start},2),MOD(${days}-1,${count})+1)`;
  end=`IF(${days}=0,${start},${start}+7*${weeks}+${offset}+${rule.endOffset})`;
 }
 return `IF(AND(ISNUMBER(${start}),ISNUMBER(${duration})),${end},"")`;
}
function make(ExcelJS,rows,{title,selected=defaults,gantt=false,period}={}){
 const chosen=new Set(selected);
 const columns=fields.filter(c=>c.key==='name'||chosen.has(c.key));
 const timeline=gantt?calendar(rows,period):[];
 const rules=chosen.has('finish')?rows.map(verifiedRule):[];
 const columnNumbers=new Map(columns.map(({key},i)=>[key,i+1]));
 const inputs=new Set(rules.some(Boolean)?['start','days']:[]);
 if(chosen.has('shift')){inputs.add('finish');inputs.add('baseFinish');}
 const helpers=[...inputs].filter(key=>!columnNumbers.has(key));
 helpers.forEach((key,i)=>columnNumbers.set(key,columns.length+timeline.length+i+1));
 const nameColumn=columns.findIndex(c=>c.key==='name')+1;
 const workbook=new ExcelJS.Workbook();
 workbook.calcProperties.fullCalcOnLoad=true;
 const sheet=workbook.addWorksheet('График',{
  views:[{state:'frozen',xSplit:nameColumn,ySplit:3,showGridLines:false}],
  properties:{outlineProperties:{summaryBelow:false,summaryRight:false}},
 });
 sheet.columns=[...columns.map(c=>({width:c.width})),...timeline.map(t=>({width:t.scale===1?6.6:10})),...helpers.map(()=>({hidden:true}))];
 const total=columns.length+timeline.length;
 const mergedText=(r,c,last,value,font)=>{
  if(c<last)sheet.mergeCells(r,c,r,last);
  const cell=sheet.getCell(r,c);cell.value=value;cell.font=font;
  cell.alignment={vertical:'middle',wrapText:true};
 };
 mergedText(1,1,total,title||'График',{name:'Arial',size:19,bold:true,color:{argb:'FF183750'}});
 sheet.getRow(1).height=33;
 const range=timeline.length?ddmm(timeline[0].start)+'.'+date(timeline[0].start).getUTCFullYear()+' — '+ddmm(timeline.at(-1).finish)+'.'+date(timeline.at(-1).finish).getUTCFullYear():'';
 const workCount=rows.filter(r=>!r.group).length;
 mergedText(2,1,total,workCount+' работ / вех'+(range?'  ·  '+range:''),{name:'Arial',size:10,color:{argb:'FF536879'}});
 sheet.getRow(2).height=19;
 const header=sheet.getRow(3);header.height=27;
 for(let i=1;i<=total;i++){
  const column=columns[i-1],periodColumn=timeline[i-columns.length-1],cell=header.getCell(i);
  cell.value=column?column.label:date(periodColumn.start);
  if(periodColumn)cell.numFmt=CALENDAR_DATE;
  cell.fill=fill(periodColumn?.sunday?'6F3944':'183750');
  cell.font={name:'Arial',size:10,bold:true,color:{argb:'FFFFFFFF'}};
  cell.alignment={horizontal:i===nameColumn?'left':'center',vertical:'middle',wrapText:true};
  cell.border={right:edge('48657C')};
 }
 const categoryColors={'row-engineering':'EDF4FA','row-finishing':'FFF6E7'};
 for(const [index,entry] of rows.entries()){
  const row=sheet.getRow(index+4),level=Math.min(7,Math.max(0,entry.depth||0));
  const bg=entry.group?(level?'EAF1F8':'DCE8F3'):categoryColors[entry.category]||(index%2?'F5F8FB':'FFFFFF');
  const [statusBg,statusInk,bar]=statusColors[entry.statusKind]||statusColors.pending;
  let height=entry.group?23:19;
  row.outlineLevel=level;
  const start=day(entry.start),finish=day(entry.finish);
  const reference=key=>row.getCell(columnNumbers.get(key)).address;
  for(const key of helpers){
   const cell=row.getCell(columnNumbers.get(key)),raw=entry[key];
   cell.value=key==='days'?(Number.isFinite(raw)?raw:null):excelDate(raw);
   cell.numFmt=key==='days'?'0':SHORT_DATE;
  }
  for(const [i,column] of columns.entries()){
   const cell=row.getCell(i+1),key=column.key,raw=entry[key],isText=['name','note','contractor','resource'].includes(key);
   const value=dateKeys.has(key)?excelDate(raw):
    key==='percent'?(Number.isFinite(raw)?raw/100:null):
    key==='days'?(Number.isFinite(raw)?raw:null):raw??null;
   if(key==='finish'&&rules[index])cell.value={formula:finishFormula(reference('start'),reference('days'),rules[index]),result:value};
   else if(key==='shift'){
    const current=reference('finish'),base=reference('baseFinish');
    const baseline=day(entry.baseFinish);
    const result=Number.isFinite(finish+baseline)?(finish-baseline)/DAY:null;
    cell.value={formula:`IF(AND(ISNUMBER(${current}),ISNUMBER(${base})),${current}-${base},"")`,result};
   }else cell.value=value;
   if(key==='status'&&!entry.group)cell.dataValidation={type:'list',formulae:['"'+statusOptions.join(',')+'"'],
    allowBlank:false,showErrorMessage:true,errorStyle:'stop',errorTitle:'Статус работы',error:'Выберите статус из списка.'};
   if(key==='percent'&&Number.isFinite(raw))cell.numFmt=Number.isInteger(raw)?'0%':'0.0%';
   else if(column.format)cell.numFmt=column.format;
   cell.fill=fill(key==='status'&&value?statusBg:bg);
   const color=key==='status'&&value?statusInk:'1B3043';
   cell.font={name:'Arial',size:10,bold:!!entry.group||key==='status'&&!!value,color:{argb:'FF'+color}};
   cell.alignment={vertical:'middle',horizontal:isText?'left':'center',wrapText:isText,...(key==='name'&&level?{indent:level}:{})};
   cell.border={bottom:edge('D4DFE9'),right:edge('E0E7EE'),...(entry.group&&!level?{top:edge('9BB3CA')}:{})};
   if(isText&&value){
    const characters=column.width-(key==='name'?3*level:0);
    const lines=String(value).split(/\r?\n/).reduce((n,s)=>n+Math.max(1,Math.ceil(s.length/characters)),0);
    height=Math.max(height,Math.min(190,lines*14+4));
   }
  }
  row.height=height;
  for(const [i,span] of timeline.entries()){
   const cell=row.getCell(columns.length+i+1),active=start<=span.finish&&finish>=span.start;
   const shade=active?(entry.critical?'992F45':entry.group?'ABBCD0':bar):entry.group?bg:span.sunday?'F7EDEF':bg;
   cell.fill=fill(shade);
   if(active&&entry.milestone){cell.value='◆';cell.font={name:'Arial',color:{argb:'FFFFFFFF'}};cell.alignment={horizontal:'center',vertical:'middle'};}
   cell.border={bottom:edge('D4DFE9'),right:edge('E0E7EE'),...(i===0?{left:edge('A4B8CA')}:{})};
  }
 }
 if(rows.length&&chosen.has('shift')){
  const column=columnNumbers.get('shift'),first=sheet.getCell(4,column).address,last=sheet.getCell(rows.length+3,column).address;
  sheet.addConditionalFormatting({ref:first+':'+last,rules:[
   {type:'expression',formulae:[`AND(ISNUMBER(${first}),${first}>0)`],style:{font:{color:{argb:'FFA33643'}}}},
   {type:'expression',formulae:[`AND(ISNUMBER(${first}),${first}<0)`],style:{font:{color:{argb:'FF226348'}}}}
  ]});
 }
 sheet.properties.outlineLevelRow=Math.max(0,...rows.map(r=>Math.min(7,r.depth||0)));
 return workbook;
}
const pendingLibraries=new Map();
function library(name,src,integrity){
 if(root[name])return Promise.resolve(root[name]);
 if(!pendingLibraries.has(name))pendingLibraries.set(name,new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=src;script.integrity=integrity;script.crossOrigin='anonymous';
  const fail=()=>{pendingLibraries.delete(name);script.remove();reject(Error('Модуль Excel не загрузился. Повторите попытку.'));};
  script.onload=()=>root[name]?resolve(root[name]):fail();
  script.onerror=fail;
  document.head.append(script);
 }));
 return pendingLibraries.get(name);
}
async function encodeWorkbook(workbook,zip){
 const bytes=await workbook.xlsx.writeBuffer();
 const dates=new Map();
 workbook.getWorksheet('График').eachRow(row=>row.eachCell(cell=>{
  if(cell.value instanceof Date)dates.set(cell.address,cell.value.toISOString());
 }));
 if(!dates.size)return bytes;
 // With an explicit OOXML date type, previews can recognize these dates without inferring the type from a custom mask.
 const sheetPath='xl/worksheets/sheet1.xml';
 const archive=zip.unzipSync(new Uint8Array(bytes));
 const xml=zip.strFromU8(archive[sheetPath]).replace(/<c r="([A-Z]+[0-9]+)"([^>]*)><v>[^<]*<\/v><\/c>/g,(cell,address,attributes)=>{
  const value=dates.get(address);
  return value?`<c r="${address}"${attributes} t="d"><v>${value}</v></c>`:cell;
 });
 archive[sheetPath]=zip.strToU8(xml);
 return zip.zipSync(archive,{level:3});
}
async function download(rows,options){
 const [ExcelJS,zip]=await Promise.all([
  library('ExcelJS','https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
   'sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz'),
  library('fflate','https://cdn.jsdelivr.net/npm/fflate@0.8.2/umd/index.js',
   'sha384-DT0Ls0mO7JmjTnT+oBuMhEJzYJO1zUqzuuMXNdnOmOQRIpN2BgSjvBV/j50NngIT')
 ]);
 const bytes=await encodeWorkbook(make(ExcelJS,rows,options),zip);
 if(options.canExport&&!options.canExport())throw Error('Доступ к графику изменился. Откройте выгрузку заново.');
 const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
 const link=document.createElement('a');
 link.href=url;
 link.download=(options.title||'График').replace(/[\\/:*?"<>|]/g,'-')+'.xlsx';
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),5000);
}
const api={fields,defaults,dayRule,make,encodeWorkbook,download};
if(typeof module!=='undefined')module.exports=api;
else root.GPR_SCHEDULE_XLSX=api;
})(typeof window==='undefined'?globalThis:window);
