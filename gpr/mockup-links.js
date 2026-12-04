'use strict';
(function(root){
  // Convert measured viewport geometry into the same content coordinates as SVG.
  function frame(work,table,timeline,scrollLeft=0,scrollTop=0,clientLeft=0,clientTop=0){
    return {left:timeline.left-work.left+scrollLeft-clientLeft,top:table.top-work.top+scrollTop-clientTop,width:Math.max(0,table.right-timeline.left),height:table.height};
  }
  const common=root.GPR_LINKS||(typeof require==='function'?require('./links'):null);
  const {box,route}=common;
  root.GPR_MOCKUP_LINKS={frame,box,route};
  if(typeof module!=='undefined')module.exports={frame,box,route};
})(typeof window!=='undefined'?window:globalThis);
