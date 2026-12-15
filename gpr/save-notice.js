'use strict';
(function(root){
const readRpcs=new Set(['gpr_role','gpr_cut_state']);
const writes=new Set(['POST','PUT','PATCH','DELETE']);
function isGraphWrite(input,init,origin){
 const method=String(init?.method||input?.method||'GET').toUpperCase();
 if(!writes.has(method))return false;
 const url=new URL(input?.url||input,origin);
 return url.origin===origin&&url.pathname.startsWith('/rest/v1/')&&
  !readRpcs.has(url.pathname.split('/rpc/')[1]);
}
function reason(status,body){
 let code;
 try{code=JSON.parse(body)?.code;}catch{}
 if(code==='53100'||/no space left on device|disk (?:is )?full/i.test(body))
  return 'В базе Supabase закончилось место. Освободите место перед повторным сохранением.';
 if(code==='25006'||/read-only transaction/i.test(body))
  return 'База Supabase работает в режиме «Только чтение». Повторите сохранение, когда запись снова станет доступна.';
 if(status===402)
  return 'Supabase ограничил доступ к проекту. Проверьте раздел Usage и лимиты тарифа.';
 return '';
}
function show(message){
 const notice=root.document.getElementById('gprSaveNotice');
 notice.querySelector('[data-save-reason]').textContent=message;
 notice.hidden=false;
 if(notice.showPopover&&!notice.matches(':popover-open'))notice.showPopover();
 notice.querySelector('button').onclick=()=>{
  if(notice.hidePopover&&notice.matches(':popover-open'))notice.hidePopover();
  notice.hidden=true;
 };
}
function watchFetch(baseUrl){
 const origin=new URL(baseUrl).origin;
 return async (input,init)=>{
  const response=await root.fetch(input,init);
  if(!response.ok&&isGraphWrite(input,init,origin)){
   const body=await response.clone().text().catch(()=>'');
   const message=reason(response.status,body);
   if(message)show(message);
  }
  return response;
 };
}
root.GPR_SAVE_NOTICE={watchFetch};
})(window);
