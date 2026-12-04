/* Shared drawing geometry for dependencies. */
(function(root){
  const sides={ОН:['end','start'],НН:['start','start'],ОО:['end','end'],НО:['start','end']};
  function box(rect,origin){
    return {start:rect.left-origin.left,end:rect.right-origin.left,
      top:rect.top-origin.top,bottom:rect.bottom-origin.top,
      y:(rect.top+rect.bottom)/2-origin.top};
  }
  function route(from,to,type='ОН',lag=0,{clearance=10,width=Infinity}={}){
    let [a,b]=sides[type]||sides.ОН, reversed=false;
    const day=(box,side)=>side==='start'?box.startDay:box.finishDay;
    // Negative offsets can encode an earlier event relative to a later one.
    if(lag<0&&day(from,a)>day(to,b)){
      [from,to]=[to,from];[a,b]=[b,a];reversed=true;
      type=Object.keys(sides).find(k=>sides[k][0]===a&&sides[k][1]===b);
    }
    const edge=(box,side)=>box.milestone?box.start+box.dayWidth/2+(side==='start'?-9:9):box[side];
    const x1=edge(from,a),x2=edge(to,b),y1=from.y,y2=to.y;
    const exit=a==='end'?1:-1,entry=b==='start'?-1:1,forward=(x2-x1)*exit;
    const clamp=x=>Math.max(0,Math.min(width,x));
    const sharedEdge=a==='start'?Math.min(x1,x2):Math.max(x1,x2);
    const sameLane=clamp(sharedEdge+exit*clearance);
    const down=y2>=y1,fromEdge=down?from.bottom:from.top,toEdge=down?to.top:to.bottom;
    const verticalGap=down?toEdge-fromEdge:fromEdge-toEdge;
    const near=clearance*.6;
    let d;
    if(a!==b&&forward>=near){
      const lane=(x1+x2)/2;
      d=`M${x1},${y1} H${lane} V${y2} H${x2}`;
    }else if(verticalGap>1&&((a!==b&&forward>=-near)||(a===b&&Math.abs(sameLane-sharedEdge)<near))){
      // At touching bars a side entry would double back. Enter from the gap between the rows.
      const inset=(box,side)=>side==='start'
        ?box.start+Math.min(3,(box.end-box.start)/3)
        :box.end-Math.min(3,(box.end-box.start)/3);
      const start=inset(from,a),end=inset(to,b),mid=(fromEdge+toEdge)/2;
      d=start===end?`M${start},${fromEdge} V${toEdge}`:`M${start},${fromEdge} V${mid} H${end} V${toEdge}`;
    }else if(a===b){
      d=`M${x1},${y1} H${sameLane} V${y2} H${x2}`;
    }else{
      // True overlaps need a detour, placed just outside the actual source bar.
      const laneY=verticalGap>1
        ?fromEdge+(down?1:-1)*Math.min(verticalGap/2,4)
        :(y1+y2)/2;
      d=`M${x1},${y1} H${clamp(x1+exit*clearance)} V${laneY} H${clamp(x2+entry*clearance)} V${y2} H${x2}`;
    }
    return {d,reversed,type,fromSide:a,toSide:b,x1,x2,y1,y2};
  }
  if(typeof module==='object'&&module.exports)module.exports={box,route};else root.GPR_LINKS={box,route};
})(typeof window!=='undefined'?window:globalThis);
