'use strict';
(function(root){
function mount(toolbar,{title,size,onChange,defaultTitle=title,defaultSize=size,allowAutomatic=false}){
 toolbar.querySelector('.print-title-controls')?.remove();
 const controls=toolbar.ownerDocument.createElement('div');
 controls.className='print-title-controls';
 controls.innerHTML='<label class="print-title-text">Заголовок <input type="text" autocomplete="off"></label><label>Шрифт заголовка <input type="range" min="8" max="30" step="1"><output></output></label><button type="button" class="btn">Сбросить заголовок</button>';
 const input=controls.querySelector('input[type=text]'),slider=controls.querySelector('input[type=range]'),output=controls.querySelector('output');
 const update=()=>{
  output.textContent=slider.value+' пт';
  onChange(input.value.trim()||(allowAutomatic?undefined:defaultTitle),+slider.value);
 };
 input.value=title??'';
 if(allowAutomatic)input.placeholder=defaultTitle||'Автоматически по листам';
 slider.value=size;
 output.textContent=slider.value+' пт';
 input.oninput=slider.oninput=update;
 controls.querySelector('button').onclick=()=>{
  input.value=allowAutomatic?'':defaultTitle;
  slider.value=defaultSize;
  update();
 };
 toolbar.prepend(controls);
 return controls;
}
root.GPR_PRINT_TITLE={mount};
})(window);
