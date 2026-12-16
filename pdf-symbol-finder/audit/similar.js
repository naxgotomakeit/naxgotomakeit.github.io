// Match in template coordinates so that quarter turns and scale do not
// fragment a family of repeats. Store only a small local descriptor per hit.
export function signature(page,w,h,x,y,angle,scale){
 const sw=Math.round(w*scale),sh=Math.round(h*scale),turn=angle/90
 const left=x-((turn%2?sh:sw)>>1),top=y-((turn%2?sw:sh)>>1)
 const out=new Float32Array(24*24)
 let sum=0,norm=0
 for(let j=0;j<48;j++)for(let i=0;i<48;i++){
  const u=Math.floor((i+.5)*sw/48),v=Math.floor((j+.5)*sh/48)
  const col=turn===0?u:turn===1?v:turn===2?sw-1-u:sh-1-v
  const row=turn===0?v:turn===1?sw-1-u:turn===2?sh-1-v:u
  const p=4*((top+row)*page.width+left+col)
  const ink=255-Math.min(page.data[p],page.data[p+1],page.data[p+2])
  out[(j>>1)*24+(i>>1)]+=ink
  sum+=ink
 }
 const mean=sum/out.length
 for(let i=0;i<out.length;i++){out[i]-=mean;norm+=out[i]*out[i]}
 if(!norm)return null
 const length=Math.sqrt(norm)
 for(let i=0;i<out.length;i++)out[i]/=length
 return out
}
function correlation(a,b){
 let dot=0
 for(let i=0;i<a.length;i++)dot+=a[i]*b[i]
 return dot
}
export function similar(group,seed){
 if(!seed?.descriptor||seed.positive>=.95)return []
 const matches=[]
 for(const r of group){
  if(r===seed||r.manual||r.removed||r.confirmed||r.positive>=.95||!r.descriptor)continue
  const score=correlation(seed.descriptor,r.descriptor)
  // Require support over the positive template as well as a close match.
  if(score>=.94 && score>=r.positive+.025)matches.push({r,score})
 }
 return matches.sort((a,b)=>b.score-a.score).map(m=>m.r)
}
export function describe(page,t,x,y,angle,scale){
 const descriptor=signature(page,t.width,t.height,x,y,angle,scale)
 const positive=descriptor&&t.reference?correlation(descriptor,t.reference):1
 return {descriptor,positive}
}
