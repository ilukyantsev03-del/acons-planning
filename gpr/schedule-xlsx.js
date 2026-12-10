'use strict';
(function(root){
const DAY=86400000;
const SHORT_DATE='dd.mm.yy';
const CALENDAR_DATE='dd.mm';
const fields=[
 ['num','№',8],['name','Работа / раздел',50],['percent','Готово',11,'0.##%'],
 ['status','Статус',20],['days','Дней',9,'0.##'],['start','Тек. начало',15,SHORT_DATE],
 ['finish','Тек. окончание',17,SHORT_DATE],['baseStart','Баз. начало',15,SHORT_DATE],
 ['baseFinish','Баз. окончание',17,SHORT_DATE],['shift','Сдвиг',11,'+0" дн.";-0" дн.";0" дн."'],
 ['contractor','Подрядчик',25],['resource','Ресурс',25],['note','Комментарий',48]
].map(([key,label,width,format])=>({key,label,width,format}));
const defaults=['num','name','percent','status','days','start','finish','shift'];
const dateKeys=new Set(['start','finish','baseStart','baseFinish']);
const statusColors={
 done:['E4F2EB','226348','7798B3'],
 running:['FFF2D6','795719','496D92'],
 paused:['F8E8E8','933D45','A77480'],
 pending:['EAF0F5','536879','9AADC0']
};
const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?Date.parse(value+'T00:00:00Z'):NaN;
const date=n=>new Date(n);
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
function make(ExcelJS,rows,{title,selected=defaults,gantt=false,period}={}){
 const chosen=new Set(selected);
 const columns=fields.filter(c=>c.key==='name'||chosen.has(c.key));
 const timeline=gantt?calendar(rows,period):[];
 const nameColumn=columns.findIndex(c=>c.key==='name')+1;
 const workbook=new ExcelJS.Workbook();
 const sheet=workbook.addWorksheet('График',{
  views:[{state:'frozen',xSplit:nameColumn,ySplit:3,showGridLines:false}],
  properties:{outlineProperties:{summaryBelow:false,summaryRight:false}},
 });
 sheet.columns=[...columns.map(c=>({width:c.width})),...timeline.map(t=>({width:t.scale===1?6.6:10}))];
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
  for(const [i,column] of columns.entries()){
   const cell=row.getCell(i+1),key=column.key,raw=entry[key],isText=['name','note','contractor','resource'].includes(key);
   const value=dateKeys.has(key)?(Number.isFinite(day(raw))?date(day(raw)):null):key==='percent'?(Number.isFinite(raw)?raw/100:null):raw??null;
   cell.value=value;
   if(key==='percent'&&Number.isFinite(raw))cell.numFmt=Number.isInteger(raw)?'0%':'0.0%';
   else if(column.format)cell.numFmt=column.format;
   cell.fill=fill(key==='status'&&value?statusBg:bg);
   const color=key==='status'&&value?statusInk:key==='shift'&&value>0?'A33643':key==='shift'&&value<0?'226348':'1B3043';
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
const api={fields,defaults,make,encodeWorkbook,download};
if(typeof module!=='undefined')module.exports=api;
else root.GPR_SCHEDULE_XLSX=api;
})(typeof window==='undefined'?globalThis:window);
