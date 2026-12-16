// IDs refer to a single scan and use the same row order in the detail file and drawing.
export function markIds(group,i){
 const ordered=[...group].sort((a,b)=>a.page-b.page||a.y-b.y||a.x-b.x)
 return new Map(ordered.map((hit,j)=>[hit,'S'+(i+1)+'-'+(j+1)]))
}
export function quantities(name,templates,report){
 const columns=['drawing','symbol_id','symbol','expected','counted','counted_minus_expected',
  'pending','excluded','manual_included','review_status',...report.pages.map(p=>'page_'+p+'_counted')]
 return [columns,...templates.map((t,i)=>{
  const counts=new Map(report.pages.map(p=>[p,0]))
  let kept=0,manual=0,excluded=0,pending=0
  for(const r of report.items[i]){
   if(r.removed)excluded++
   else if(r.pending)pending++
   else{
    kept++
    if(r.manual)manual++
    counts.set(r.page,counts.get(r.page)+1)
   }
  }
  const delta=t.qty===''?'':kept-t.qty
  const state=pending?'pending_review':!kept?'check_zero':delta===''?'count_only':
   delta===0?'on_target':delta<0?'short':'over'
  return [name,'S'+(i+1),t.name,t.qty,kept,delta,pending,excluded,manual,state,...counts.values()]
 })]
}

export function markedPage(source,name,templates,report,page){
 const canvas=document.createElement('canvas')
 const factor=Math.min(2,Math.max(1,1440/source.width),Math.sqrt(12000000/(source.width*source.height)))
 const w=Math.round(source.width*factor),h=Math.round(source.height*factor)
 const width=Math.max(900,w),left=Math.floor((width-w)/2)
 const unit=Math.max(1,Math.min(2,width/1500))
 const top=Math.round(84*unit),step=Math.round(32*unit)
 canvas.width=width
 canvas.height=top+h+step*(templates.length+1)+16
 if(canvas.width>16384||canvas.height>16384)throw Error('Page too large to mark. Reduce scale and rescan.')
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='white';ctx.fillRect(0,0,width,canvas.height)
 ctx.drawImage(source,left,top,w,h)
 ctx.fillStyle='#10253c';ctx.fillRect(0,0,width,top)
 ctx.fillStyle='white';ctx.font='bold '+22*unit+'px sans-serif'
 ctx.fillText('Page '+page+'   /   '+name,20*unit,32*unit,width-40*unit)
 const colors=['#00684f','#6338aa','#995000','#b42b34']
 const key=['Counted','Manual (counted)','Pending','Excluded']
 ctx.font='bold '+15*unit+'px sans-serif'
 for(let i=0;i<4;i++){
  const x=20*unit+i*width/4
  ctx.fillStyle=colors[i];ctx.fillRect(x,46*unit,18*unit,18*unit)
  ctx.fillStyle='white';ctx.fillText(key[i],x+25*unit,61*unit)
 }
 const text=(label,x,y,max)=>ctx.fillText(label,x,y,max)
 const footer=(i,title,values)=>{
  const y=top+h+(i+1)*step-8*unit
  ctx.fillStyle=i?'#f0f5fa':'#dae6f2';ctx.fillRect(0,y-step+8*unit,width,step-1)
  ctx.fillStyle='#10253c';ctx.font=(i?'':'bold ')+15*unit+'px sans-serif'
  text(title,16*unit,y,width*.49-16*unit)
  values.forEach((v,k)=>text(String(v),width*(.51+.122*k),y,width*.115))
 }
 footer(0,'Symbol · this page only',['Counted','Manual incl.','Pending','Excluded'])
 const z=report.z*factor
 const used=[]
 templates.forEach((t,i)=>{
  const totals=[0,0,0,0]
  const ids=markIds(report.items[i],i)
  report.items[i].forEach(r=>{
   if(r.page!==page)return
   const state=r.removed?3:r.pending?2:r.manual?1:0
   totals[state]++
   if(state===1)totals[0]++
   const color=colors[state],x=left+r.x*z,y=top+r.y*z,d=r.radius*z
   ctx.strokeStyle=color;ctx.lineWidth=2.5*unit
   ctx.beginPath();ctx.arc(x,y,d,0,2*Math.PI);ctx.stroke()
   if(r.removed){
    ctx.beginPath();ctx.moveTo(x-d*.7,y-d*.7);ctx.lineTo(x+d*.7,y+d*.7);ctx.stroke()
   }
   const id=ids.get(r),bh=20*unit
   ctx.font='bold '+13*unit+'px sans-serif'
   const bw=Math.ceil(ctx.measureText(id).width+10*unit)
   const options=[[x+d*.7,y-d*.7-bh],[x-d*.7-bw,y-d*.7-bh],[x+d*.7,y+d*.7],[x-d*.7-bw,y+d*.7]]
   const [a,b]=options.find(([a,b])=>a>=0&&a+bw<=width&&b>=top&&b+bh<=top+h&&
    !used.some(([u,v,l])=>a<u+l&&a+bw>u&&Math.abs(b-v)<bh))||
    [Math.max(0,Math.min(width-bw,x)),Math.max(top,Math.min(top+h-bh,y))]
   used.push([a,b,bw])
   ctx.fillStyle=color;ctx.fillRect(a,b,bw,bh)
   ctx.fillStyle='white';text(id,a+5*unit,b+15*unit,bw)
  })
  footer(i+1,'S'+(i+1)+'   '+t.name,totals)
 })
 return canvas
}
