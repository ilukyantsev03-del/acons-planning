const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');
const InlineEdits=require('./inline-edits');

test('An in-flight save preserves newer values and edits in other rows',async()=>{
 const {document}=parseHTML('<main><div><input data-id="a"></div><div><input data-id="b"></div></main>');
 const host=document.querySelector('main'),[a,b]=host.querySelectorAll('input'),writes=[];
 let resume,start,renders=0;
 const first=new Promise(resolve=>{resume=resolve;});
 const started=new Promise(resolve=>{start=resolve;});
 const edits=new InlineEdits(host,{
  identify:input=>input.dataset.id?{id:input.dataset.id,field:'percent'}:null,
  read:()=>0,
  save:async ({id},value)=>{writes.push([id,value]);if(writes.length===1){start();await first;}},
  render:()=>{renders++;}
 });
 a.value='10';edits.queue(a,true);
 await started;
 a.value='11';edits.queue(a);
 a.value='12';edits.queue(a);
 b.value='50';edits.queue(b);
 const flushed=edits.flush();
 assert.equal(renders,0);
 resume();
 await flushed;
 assert.deepEqual(writes,[['a','10'],['a','12'],['b','50']]);
 assert.equal(renders,1);
});

test('A failed save is displayed at its cell and does not block the next row',async()=>{
 const {document}=parseHTML('<main><div><input data-id="a"></div><div><input data-id="b"></div></main>');
 const host=document.querySelector('main'),[a,b]=host.querySelectorAll('input'),saved=[];
 const edits=new InlineEdits(host,{
  identify:input=>input.dataset.id?{id:input.dataset.id,field:'duration'}:null,
  read:()=>1,
  save:async ({id},value)=>{if(id==='a'&&value==='0')throw new Error('Минимум 1 день');saved.push(id);},
  render(){}
 });
 a.value='0';edits.queue(a);
 b.value='2';edits.queue(b);
 await edits.flush();
 assert.match(a.parentElement.textContent,/Минимум 1 день/);
 assert.equal(a.value,'0');
 assert.equal(a.getAttribute('aria-invalid'),'true');
 assert.deepEqual(saved,['b']);
 a.value='3';edits.queue(a);
 await edits.flush();
 assert.equal(a.getAttribute('aria-invalid'),null);
 assert.deepEqual(saved,['b','a']);
});
